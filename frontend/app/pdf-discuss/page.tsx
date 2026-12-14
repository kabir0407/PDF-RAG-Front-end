"use client";

import { useState, useRef, useEffect, useSyncExternalStore, useCallback } from "react";
import Link from "next/link";
import { Show, SignInButton, UserButton, useAuth, useUser } from "@clerk/nextjs";
import ChatWindow, { type ChatMessage } from "../components/ChatWindow";
import BillingModal, { type QuotaSummary } from "../components/BillingModal";
import {
  type DocumentData,
  type SearchResult,
  type ApiDocumentPayload,
  type ToastItem,
  escapeRegExp,
  renderHighlightedText,
  mapApiDocument,
} from "./types";
import UploadModal from "./components/UploadModal";
import { ShareModal, ExportModal } from "./components/ShareExportModals";
import DeleteConfirmModal from "./components/DeleteConfirmModal";
import ToastContainer from "./components/ToastContainer";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000";
const subscribeNoop = () => () => {};
const getSpeechRecognitionSupport = () => {
  if (typeof window === "undefined") return false;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
};

export default function PDFDiscussPage() {
  const { user } = useUser();
  const { getToken } = useAuth();

  // Authenticated fetch wrapper for the backend (sends Clerk JWT when available).
  const apiFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      let token: string | null = null;
      try {
        token = await getToken();
      } catch {
        token = null;
      }
      const headers = new Headers(init?.headers);
      if (token) headers.set("Authorization", `Bearer ${token}`);
      return fetch(url, { ...init, headers });
    },
    [getToken]
  );

  // Document Collection State (100% Dynamic, starts empty or loaded from backend)
  const [documents, setDocuments] = useState<DocumentData[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<number>(1);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [activeCitationJump, setActiveCitationJump] = useState<string | null>(null);

  // Layout View Mode: 'split' | 'viewer-focus' | 'chat-focus'
  const [viewMode, setViewMode] = useState<"split" | "viewer-focus" | "chat-focus">("split");
  // Resizable chat panel width (desktop) — issue 1.
  const [chatWidth, setChatWidth] = useState<number>(760);
  const [isResizingChat, setIsResizingChat] = useState<boolean>(false);
  const chatSectionRef = useRef<HTMLElement>(null);
  const startResizeChat = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = chatSectionRef.current?.getBoundingClientRect().width || chatWidth;
    const parentW = chatSectionRef.current?.parentElement?.clientWidth || window.innerWidth;
    const minViewerW = sidebarOpen ? 620 : 400;
    const maxW = Math.max(420, Math.min(1100, parentW - minViewerW));

    setIsResizingChat(true);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    const onMove = (ev: MouseEvent) => {
      const nextW = Math.round(Math.max(380, Math.min(maxW, startW + (startX - ev.clientX))));
      setChatWidth(nextW);
    };
    const onUp = () => {
      setIsResizingChat(false);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      window.removeEventListener("blur", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    window.addEventListener("blur", onUp);
  };
  // Canvas View Mode: 'native' (embedded PDF viewer) | 'text' (readable text layer)
  const [canvasViewMode, setCanvasViewMode] = useState<"text" | "native">("native");
  const [pdfBlobState, setPdfBlobState] = useState<{ docId: string; url: string } | null>(null);
  const [pdfBlobError, setPdfBlobError] = useState<string | null>(null);

  // Sidebar States
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<"thumbnails" | "outline" | "metadata">("thumbnails");

  // In-Page & Cross-Page Search
  const [docSearchQuery, setDocSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearchingDoc, setIsSearchingDoc] = useState<boolean>(false);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState<boolean>(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef<number>(1);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (type: ToastItem["type"], message: string) => {
      toastSeqRef.current += 1;
      const id = `toast-${toastSeqRef.current}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Modals & Upload
  const [uploadModalOpen, setUploadModalOpen] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgressPercent, setUploadProgressPercent] = useState<number>(0);
  const [uploadProgressText, setUploadProgressText] = useState<string>("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingProtectedFile, setPendingProtectedFile] = useState<File | null>(null);
  const [pdfPassword, setPdfPassword] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [docMenuOpen, setDocMenuOpen] = useState<boolean>(false);
  const docDropdownRef = useRef<HTMLDivElement>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [deleteConfirmDoc, setDeleteConfirmDoc] = useState<DocumentData | null>(null);

  // Chat Messages, Multi-PDF Scope & Streaming
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [inputQuestion, setInputQuestion] = useState<string>("");
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const [compareDocIds, setCompareDocIds] = useState<string[]>([]);
  // Voice input & Neural Read-aloud
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingVoiceMsgId, setLoadingVoiceMsgId] = useState<string | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const ttsCacheRef = useRef<Map<string, string>>(new Map());
  const voiceSupported = useSyncExternalStore(
    subscribeNoop,
    getSpeechRecognitionSupport,
    () => false
  );
  const [isListening, setIsListening] = useState<boolean>(false);
  const speechRecRef = useRef<{ stop: () => void; abort?: () => void } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const msgSeqRef = useRef<number>(1);
  // Cancellation (F9): stop an in-flight stream.
  const abortRef = useRef<AbortController | null>(null);
  const cancelKeyRef = useRef<string | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [quota, setQuota] = useState<QuotaSummary | null>(null);
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [highlightedPlan, setHighlightedPlan] = useState<"plus" | "pro" | null>(null);

  // Background PDF processing state (shown in ChatWindow while PDF preview is active)
  const [isProcessingDoc, setIsProcessingDoc] = useState<boolean>(false);
  const [processingPercent, setProcessingPercent] = useState<number>(0);
  const [processingText, setProcessingText] = useState<string>("");

  // Free-tier quota lock flags
  const isFreeTier = Boolean(quota?.enabled && quota.plan === "free");
  const isUploadLocked = Boolean(isFreeTier && quota && quota.remaining.pdfs <= 0);
  const isChatLocked = Boolean(isFreeTier && quota && quota.remaining.questions <= 0);

  const openUploadOrUpgrade = () => {
    if (isUploadLocked) {
      setHighlightedPlan("plus");
      setBillingModalOpen(true);
      addToast("info", "Free-tier upload limit reached. Upgrade to upload more PDFs.");
      return;
    }
    setUploadError(null);
    setUploadModalOpen(true);
  };

  // Restore saved workspace preferences on mount
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const savedWidth = Number(window.localStorage.getItem("pdf_discuss_chat_width"));
        if (Number.isFinite(savedWidth) && savedWidth >= 380 && savedWidth <= 1100) {
          setChatWidth(savedWidth);
        }
        const savedView = window.localStorage.getItem("pdf_discuss_view_mode");
        if (savedView === "split" || savedView === "viewer-focus" || savedView === "chat-focus") {
          setViewMode(savedView);
        }
        const savedCanvas = window.localStorage.getItem("pdf_discuss_canvas_mode");
        if (savedCanvas === "native" || savedCanvas === "text") {
          setCanvasViewMode(savedCanvas);
        }
      } catch {
        // Ignore storage access errors
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem("pdf_discuss_chat_width", String(chatWidth));
    } catch {
      // Ignore storage access errors
    }
  }, [chatWidth]);

  useEffect(() => {
    try {
      window.localStorage.setItem("pdf_discuss_view_mode", viewMode);
    } catch {
      // Ignore storage access errors
    }
  }, [viewMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem("pdf_discuss_canvas_mode", canvasViewMode);
    } catch {
      // Ignore storage access errors
    }
  }, [canvasViewMode]);

  // Open BillingModal automatically when arriving via /pdf-discuss?upgrade=plus|pro
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const upg = params.get("upgrade");
    if (upg === "plus" || upg === "pro") {
      const id = window.setTimeout(() => {
        setHighlightedPlan(upg);
        setBillingModalOpen(true);
        params.delete("upgrade");
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
        window.history.replaceState({}, "", nextUrl);
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, []);

  const refreshQuota = useCallback(async () => {
    try {
      const res = await apiFetch(`${BACKEND_URL}/api/quota`);
      if (res.ok) {
        const data = await res.json();
        setQuota(data);
      }
    } catch {
      // ignore offline
    }
  }, [apiFetch, setQuota]);

  // Active Document & Multi-Document Chat Scope
  const currentDoc = documents.find((d) => d.id === selectedDocId) || documents[0] || null;
  const activeChatDocIds = (() => {
    const validCompare = compareDocIds.filter((id) => documents.some((d) => d.id === id));
    if (validCompare.length > 0) return validCompare;
    return currentDoc ? [currentDoc.id] : [];
  })();
  const chatScopeKey = [...activeChatDocIds].sort().join(",");
  const isMultiDocChat = activeChatDocIds.length > 1;

  const activePdfBlobUrl =
    currentDoc && pdfBlobState?.docId === currentDoc.id ? pdfBlobState.url : null;

  // Fetch the active PDF binary with the Clerk JWT so <iframe> and new-tab links work under REQUIRE_AUTH=true.
  useEffect(() => {
    if (!currentDoc) return;
    if (currentDoc.status === "indexing" && pdfBlobState?.docId === currentDoc.id) {
      return;
    }
    const docId = currentDoc.id;
    let ignore = false;
    let createdUrl: string | null = null;

    const loadPdfBlob = async () => {
      try {
        const res = await apiFetch(`${BACKEND_URL}/api/documents/${docId}/file`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const blob = await res.blob();
        if (ignore) return;
        createdUrl = URL.createObjectURL(blob);
        setPdfBlobError(null);
        setPdfBlobState({ docId, url: createdUrl });
      } catch {
        if (!ignore) {
          setPdfBlobError("Unable to load PDF preview.");
        }
      }
    };

    void loadPdfBlob();
    return () => {
      ignore = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [currentDoc, apiFetch, pdfBlobState?.docId]);

  // 1. Fetch real documents from backend on load (supporting ?doc=<id> deep-links)
  useEffect(() => {
    let ignore = false;
    const requestedDocId =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("doc")
        : null;

    const loadDocuments = async () => {
      try {
        const res = await apiFetch(`${BACKEND_URL}/api/documents`);
        if (!res.ok) {
          if (!ignore && res.status >= 500) {
            addToast("error", "Unable to load your documents right now.");
          }
          return;
        }
        if (ignore) return;
        const data = await res.json();
        if (ignore) return;

        if (data && data.documents && data.documents.length > 0) {
          const mappedDocs: DocumentData[] = (data.documents as ApiDocumentPayload[]).map((d) =>
            mapApiDocument(d, "Uploaded File")
          );
          setDocuments(mappedDocs);

          const matchedRequested =
            requestedDocId && mappedDocs.find((d) => d.id === requestedDocId);
          if (matchedRequested) {
            setSelectedDocId(matchedRequested.id);
            setActivePage(1);
          } else {
            setSelectedDocId((prev) =>
              prev && mappedDocs.some((d) => d.id === prev) ? prev : mappedDocs[0].id
            );
          }
        } else {
          setDocuments([]);
          setSelectedDocId(null);
        }
      } catch {
        if (!ignore) {
          addToast("error", "Could not reach the document service. Check your connection.");
        }
      }
    };

    void loadDocuments();
    return () => {
      ignore = true;
    };
  }, [apiFetch, addToast]);

  // Global keyboard shortcuts: Escape closes modals, Ctrl/Cmd+K focuses search, Left/Right flips pages
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (deleteConfirmDoc && !deletingDocId) {
          setDeleteConfirmDoc(null);
          return;
        }
        if (exportModalOpen) {
          setExportModalOpen(false);
          return;
        }
        if (shareModalOpen) {
          setShareModalOpen(false);
          return;
        }
        if (uploadModalOpen && !isUploading) {
          setUploadModalOpen(false);
          return;
        }
        if (billingModalOpen) {
          setBillingModalOpen(false);
          return;
        }
        if (searchDropdownOpen) {
          setSearchDropdownOpen(false);
          return;
        }
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isTyping || !currentDoc) return;

      if (e.key === "ArrowLeft") {
        setActivePage((p) => Math.max(1, p - 1));
      } else if (e.key === "ArrowRight") {
        setActivePage((p) => Math.min(currentDoc.totalPages, p + 1));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    deleteConfirmDoc,
    deletingDocId,
    exportModalOpen,
    shareModalOpen,
    uploadModalOpen,
    isUploading,
    billingModalOpen,
    searchDropdownOpen,
    currentDoc,
  ]);

  // Real backend health (replaces hardcoded "AI Ready"; F15)
  useEffect(() => {
    let ignore = false;
    const checkHealth = async () => {
      try {
        const res = await apiFetch(`${BACKEND_URL}/health/ready`);
        if (!ignore) setBackendOnline(res.ok);
      } catch {
        if (!ignore) setBackendOnline(false);
      }
    };
    const loadInitialQuota = async () => {
      try {
        const res = await apiFetch(`${BACKEND_URL}/api/quota`);
        if (res.ok && !ignore) {
          const data = await res.json();
          if (!ignore) setQuota(data);
        }
      } catch {
        // ignore offline
      }
    };
    void checkHealth();
    void loadInitialQuota();
    const id = setInterval(checkHealth, 15000);
    return () => {
      ignore = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cross-page semantic search via backend
  useEffect(() => {
    const query = docSearchQuery.trim();
    if (!currentDoc || query.length < 2) {
      return;
    }

    let ignore = false;
    const timer = setTimeout(async () => {
      setIsSearchingDoc(true);
      try {
        const res = await apiFetch(
          `${BACKEND_URL}/api/documents/${currentDoc.id}/search?q=${encodeURIComponent(query)}`
        );
        if (!res.ok) {
          if (!ignore && res.status >= 500) {
            addToast("error", "Document search is temporarily unavailable.");
          }
          return;
        }
        if (ignore) return;
        const data = await res.json();
        if (!ignore && Array.isArray(data.results)) {
          setSearchResults(data.results);
          setSearchDropdownOpen(true);
        }
      } catch {
        if (!ignore) setSearchResults([]);
      } finally {
        if (!ignore) setIsSearchingDoc(false);
      }
    }, 300);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [docSearchQuery, currentDoc, apiFetch, addToast]);

  // Close search dropdown on outside click
  useEffect(() => {
    if (!searchDropdownOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [searchDropdownOpen]);

  // Clean up speech synthesis, neural audio, & microphone on unmount
  useEffect(() => {
    const cache = ttsCacheRef.current;
    return () => {
      speechRecRef.current?.stop();
      audioPlayerRef.current?.pause();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  // Scroll to bottom of chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isAiThinking]);

  // Load persisted chat history whenever active document / multi-PDF scope changes
  useEffect(() => {
    if (!chatScopeKey) {
      return;
    }

    let ignore = false;
    const loadHistory = async () => {
      try {
        const res = await apiFetch(
          `${BACKEND_URL}/api/chats?doc_ids=${encodeURIComponent(chatScopeKey)}`
        );
        if (!res.ok) {
          if (!ignore && res.status >= 500) {
            addToast("error", "Unable to load saved chat history.");
          }
          return;
        }
        if (ignore) return;
        const data = await res.json();
        if (!ignore && Array.isArray(data.messages)) {
          setChatMessages(data.messages);
        }
      } catch {
        // Ignore network errors while loading saved history
      }
    };

    void loadHistory();
    return () => {
      ignore = true;
    };
  }, [chatScopeKey, apiFetch, addToast]);

  // Handle citation click -> switch doc if needed and jump to page
  const handleCitationClick = (page: number, tag: string, docId?: string) => {
    if (docId && docId !== currentDoc?.id && documents.some((d) => d.id === docId)) {
      setSelectedDocId(docId);
    }
    setActivePage(page);
    setActiveCitationJump(tag);
    setTimeout(() => setActiveCitationJump(null), 2500);
  };

  const stopAllSpeech = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
      audioPlayerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const speakWithBrowserFallback = (msgId: string, rawText: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const plainText = rawText
      .replace(/\[Page\s+(\d+)\]/gi, "Page $1")
      .replace(/[*#`_~|>]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const utterance = new SpeechSynthesisUtterance(plainText);
    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
      voices.find((v) => /natural|neural|google us english|aria|jenny/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith("en"));
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.rate = 1.02;
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    try { window.speechSynthesis.resume(); } catch { /* noop */ }
    setSpeakingMsgId(msgId);
  };

  const handleSpeakAnswer = async (msgId: string, rawText: string) => {
    if (speakingMsgId === msgId) {
      stopAllSpeech();
      return;
    }
    stopAllSpeech();

    const cachedUrl = ttsCacheRef.current.get(msgId);
    if (cachedUrl) {
      const audio = new Audio(cachedUrl);
      audioPlayerRef.current = audio;
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = () => setSpeakingMsgId(null);
      setSpeakingMsgId(msgId);
      await audio.play().catch(() => setSpeakingMsgId(null));
      return;
    }

    setLoadingVoiceMsgId(msgId);
    try {
      const formData = new FormData();
      formData.append("text", rawText);
      formData.append("voice", "Kore");
      const res = await apiFetch(`${BACKEND_URL}/api/tts`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        throw new Error(`TTS HTTP ${res.status}`);
      }
      const audioBlob = await res.blob();
      const objectUrl = URL.createObjectURL(audioBlob);
      if (ttsCacheRef.current.size >= 20) {
        const oldestKey = ttsCacheRef.current.keys().next().value;
        if (oldestKey) {
          const oldestUrl = ttsCacheRef.current.get(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          ttsCacheRef.current.delete(oldestKey);
        }
      }
      ttsCacheRef.current.set(msgId, objectUrl);
      void refreshQuota();

      const audio = new Audio(objectUrl);
      audioPlayerRef.current = audio;
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = () => setSpeakingMsgId(null);
      setSpeakingMsgId(msgId);
      await audio.play();
    } catch {
      speakWithBrowserFallback(msgId, rawText);
    } finally {
      setLoadingVoiceMsgId(null);
    }
  };

  const handleToggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    if (isListening) {
      speechRecRef.current?.stop();
      setIsListening(false);
      return;
    }

    type SpeechRecognitionCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      continuous: boolean;
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: ((event: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    };

    const speechWindow = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) return;

    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInputQuestion((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        chatInputRef.current?.focus();
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    // stop any in-flight session before starting a new one
    try { speechRecRef.current?.abort?.(); } catch { /* noop */ }
    speechRecRef.current = recognition;
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      // already started / not allowed; reset state
      setIsListening(false);
      speechRecRef.current = null;
    }
  };

  // Switch document
  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    setCompareDocIds([]);
    setActivePage(1);
  };

  // Close document selector dropdown on outside click
  useEffect(() => {
    if (!docMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (docDropdownRef.current && !docDropdownRef.current.contains(event.target as Node)) {
        setDocMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [docMenuOpen]);

  // Delete Document Handlers
  const handleRequestDeleteDocument = (e: React.MouseEvent, doc: DocumentData) => {
    e.stopPropagation();
    if (deletingDocId === doc.id) return;
    setDocMenuOpen(false);
    setDeleteConfirmDoc(doc);
  };

  const handleConfirmDeleteDocument = async () => {
    if (!deleteConfirmDoc || deletingDocId) return;
    const docId = deleteConfirmDoc.id;

    setDeletingDocId(docId);
    try {
      const res = await apiFetch(`${BACKEND_URL}/api/documents/${docId}`, { method: "DELETE" });
      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }
      const updated = documents.filter((d) => d.id !== docId);
      setDocuments(updated);
      if (selectedDocId === docId || currentDoc?.id === docId) {
        setSelectedDocId(updated.length > 0 ? updated[0].id : null);
        setActivePage(1);
        setChatMessages([]);
      }
      setDeleteConfirmDoc(null);
      addToast("success", `Deleted "${deleteConfirmDoc.name}".`);
    } catch {
      addToast("error", "Could not delete the document. Please try again.");
    } finally {
      setDeletingDocId(null);
    }
  };

  // Real Async Upload Handler: closes modal after upload, previews PDF, and tracks processing in ChatWindow
  const handleRealUpload = async (file: File, password?: string) => {
    if (isUploading || isProcessingDoc) return;
    if (isUploadLocked) {
      setUploadModalOpen(false);
      setHighlightedPlan("plus");
      setBillingModalOpen(true);
      addToast("info", "Free-tier upload limit reached. Upgrade to upload more PDFs.");
      return;
    }
    if (!file || !file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError("Please choose a valid PDF (.pdf) file.");
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    setUploadProgressPercent(5);
    setUploadProgressText(password ? "Unlocking & uploading PDF..." : "Uploading PDF...");

    let uploadedDocId: string | null = null;
    let localPreviewUrl: string | null = null;

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (password) {
        formData.append("password", password);
      }

      const token = await getToken().catch(() => null);

      // 1. Upload file with XHR to track transfer progress (0% -> 100%)
      const queuedData = await new Promise<{ doc_id: string; job_id: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${BACKEND_URL}/api/documents/upload-async`);
        if (token) {
          xhr.setRequestHeader("Authorization", `Bearer ${token}`);
        }
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            const pct = Math.max(5, Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
            setUploadProgressPercent(pct);
            setUploadProgressText(`Uploading PDF... ${pct}%`);
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(JSON.parse(xhr.responseText));
            } catch {
              reject(new Error("Invalid response from document service."));
            }
          } else {
            let detail = "We could not upload this PDF right now. Please try again.";
            try {
              const parsed = JSON.parse(xhr.responseText);
              if (parsed?.detail) detail = parsed.detail;
            } catch {}
            if (xhr.status === 422 && /password-protected|incorrect pdf password/i.test(detail)) {
              setPendingProtectedFile(file);
              if (/this pdf is password-protected/i.test(detail)) {
                reject(new Error("__PASSWORD_PROMPT__"));
                return;
              }
            }
            reject(new Error(detail));
          }
        };
        xhr.onerror = () => reject(new Error("Could not reach the document service right now."));
        xhr.send(formData);
      });

      const docId = queuedData.doc_id;
      if (!docId) {
        throw new Error("Upload did not return a document ID.");
      }
      uploadedDocId = docId;
      setPendingProtectedFile(null);
      setPdfPassword("");

      // Upload finished in local/Supabase storage -> close modal & immediately preview PDF
      // (For password-unlocked PDFs, skip the encrypted local File blob and let the viewer load the unlocked copy from backend)
      setPdfBlobError(null);
      if (!password) {
        localPreviewUrl = URL.createObjectURL(file);
        setPdfBlobState({ docId, url: localPreviewUrl });
      } else {
        setPdfBlobState(null);
      }

      const pendingDoc: DocumentData = {
        id: docId,
        name: file.name,
        category: "Processing PDF",
        totalPages: 1,
        fileSize: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        uploadDate: "Just now",
        status: "indexing",
        ragChunks: 0,
        confidence: "Indexing...",
        pages: {},
        samplePrompts: [],
      };
      setDocuments((prev) => [pendingDoc, ...prev.filter((d) => d.id !== docId)]);
      setSelectedDocId(docId);
      setActivePage(1);
      setCanvasViewMode("native");
      if (viewMode === "chat-focus") {
        setViewMode("split");
      }
      setChatMessages([]);
      setUploadModalOpen(false);
      setIsUploading(false);
      setUploadProgressPercent(0);
      setUploadProgressText("");

      setIsProcessingDoc(true);
      setProcessingPercent(5);
      setProcessingText("Reading & extracting PDF pages...");

      // 2. Poll /api/documents/{doc_id}/status until ready or failed (5% -> 99%)
      const maxTotalMs = 15 * 60 * 1000;
      const maxIdleMs = 3 * 60 * 1000;
      const startedAt = Date.now();
      let lastProgressAt = Date.now();
      let lastBackendProgress = -1;
      let isReady = false;

      while (Date.now() - startedAt < maxTotalMs && Date.now() - lastProgressAt < maxIdleMs) {
        await new Promise((r) => setTimeout(r, 600));
        const statusRes = await apiFetch(`${BACKEND_URL}/api/documents/${docId}/status`);
        if (!statusRes.ok) continue;
        const statusData = await statusRes.json();
        const backendProgress = Number(statusData?.job?.progress ?? 10);
        if (backendProgress > lastBackendProgress) {
          lastBackendProgress = backendProgress;
          lastProgressAt = Date.now();
        }
        const mappedPct = Math.max(5, Math.min(99, Math.round(backendProgress)));
        setProcessingPercent((prev) => Math.max(prev, mappedPct));

        const stage = String(statusData?.job?.stage || "");
        if (stage.startsWith("extracting")) {
          const match = stage.match(/\((\d+\/\d+)\)/);
          setProcessingText(
            match ? `Extracting & reading page ${match[1]}...` : "Extracting & reading PDF pages..."
          );
        } else if (stage === "indexing") {
          setProcessingText("Chunking, generating embeddings & indexing...");
        } else if (stage === "summarizing") {
          setProcessingText("Generating summary & starter questions...");
        }

        if (statusData.status === "ready") {
          isReady = true;
          setProcessingPercent(100);
          setProcessingText("Finalizing workspace...");
          break;
        }
        if (statusData.status === "failed") {
          throw new Error(
            statusData?.job?.error || "We could not process this PDF right now. Please try again."
          );
        }
      }

      if (!isReady) {
        throw new Error(
          "Processing is taking longer than expected. Please wait a moment and refresh your document list."
        );
      }

      // 3. Fetch full processed document
      const docRes = await apiFetch(`${BACKEND_URL}/api/documents/${docId}`);
      if (!docRes.ok) {
        throw new Error("Document finished processing, but could not be loaded.");
      }
      const docData = await docRes.json();
      if (docData?.document) {
        const newDoc = mapApiDocument(docData.document as ApiDocumentPayload, "Just now");
        setDocuments((prev) => [newDoc, ...prev.filter((d) => d.id !== newDoc.id)]);
        setSelectedDocId(newDoc.id);
        void refreshQuota();
        addToast("success", `"${newDoc.name}" is ready for chat!`);
      }
    } catch (err: unknown) {
      const errMessage = err instanceof Error ? err.message : "";
      if (errMessage === "__PASSWORD_PROMPT__") {
        setUploadError(null);
        return;
      }
      const isUpstreamRateLimit =
        /RESOURCE_EXHAUSTED|generativelanguage\.googleapis\.com|embed_content|rate[- ]?limit|\b429\b/i.test(
          errMessage
        );
      const friendlyMessage = isUpstreamRateLimit
        ? "The AI embedding service is temporarily rate-limited (too many tokens per minute). Please wait about 60 seconds and try again, or upload a smaller PDF."
        : errMessage && !errMessage.toLowerCase().includes("failed to fetch")
        ? errMessage
        : "Could not reach the document service right now. Please check your connection and try again.";

      if (uploadedDocId) {
        if (localPreviewUrl) {
          URL.revokeObjectURL(localPreviewUrl);
        }
        setDocuments((prev) => {
          const remaining = prev.filter((d) => d.id !== uploadedDocId);
          setSelectedDocId(remaining.length > 0 ? remaining[0].id : null);
          return remaining;
        });
        addToast("error", friendlyMessage);
      } else {
        setUploadError(friendlyMessage);
      }
    } finally {
      setIsUploading(false);
      setUploadProgressPercent(0);
      setUploadProgressText("");
      setIsProcessingDoc(false);
      setProcessingPercent(0);
      setProcessingText("");
    }
  };

  // Real Streaming Chat Handler
  const submitQuestion = async (questionText: string) => {
    if (
      !questionText.trim() ||
      isAiThinking ||
      !currentDoc ||
      currentDoc.status === "indexing" ||
      isProcessingDoc ||
      isChatLocked
    ) {
      return;
    }

    const userText = questionText.trim();
    setInputQuestion("");
    if (chatInputRef.current) {
      chatInputRef.current.style.height = "auto";
    }

    msgSeqRef.current += 1;
    const seq = msgSeqRef.current;
    const userMsgId = `usr-${seq}`;
    const timeLabel = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const newMsg: ChatMessage = {
      id: userMsgId,
      sender: "user",
      text: userText,
      timestamp: timeLabel,
    };

    const aiMsgId = `ai-${seq}`;
    const pendingAiMsg: ChatMessage = {
      id: aiMsgId,
      sender: "ai",
      text: "",
      timestamp: timeLabel,
      citationPills: [],
    };

    const previousHistory = chatMessages.map((m) => ({
      sender: m.sender,
      text: m.text,
    }));

    setChatMessages((prev) => [...prev, newMsg, pendingAiMsg]);
    setIsAiThinking(true);

    const controller = new AbortController();
    abortRef.current = controller;
    cancelKeyRef.current = null;

    try {
      const formData = new FormData();
      formData.append("doc_id", currentDoc.id);
      formData.append("doc_ids", JSON.stringify(activeChatDocIds));
      formData.append("message", userText);
      formData.append("history", JSON.stringify(previousHistory));
      formData.append("user_msg_id", userMsgId);
      formData.append("ai_msg_id", aiMsgId);
      formData.append("timestamp_label", timeLabel);

      const response = await apiFetch(`${BACKEND_URL}/api/chat/stream`, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }

      cancelKeyRef.current = response.headers.get("X-Cancel-Key");
      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let sseBuffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split("\n\n");
        sseBuffer = events.pop() ?? "";

        for (const eventBlock of events) {
          const trimmed = eventBlock.trim();
          if (trimmed.startsWith("data: ")) {
            try {
              const data = JSON.parse(trimmed.replace("data: ", ""));
              if (data.type === "citations") {
                setChatMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsgId
                      ? {
                          ...m,
                          citationPills: data.citations,
                          thoughtProcess: `Found ${data.citations.length} relevant ${
                            data.citations.length === 1 ? "section" : "sections"
                          }.`,
                        }
                      : m
                  )
                );
              } else if (data.type === "token") {
                const tokenText = String(data.token || "");
                setChatMessages((prev) =>
                  prev.map((m) => (m.id === aiMsgId ? { ...m, text: m.text + tokenText } : m))
                );
              } else if (data.type === "error") {
                const errText = String(data.error || "");
                setChatMessages((prev) =>
                  prev.map((m) =>
                    m.id === aiMsgId
                      ? { ...m, text: m.text ? `${m.text}\n\n${errText}` : errText }
                      : m
                  )
                );
              }
            } catch {
              // Ignore malformed SSE payload
            }
          }
        }
      }
    } catch (err) {
      // AbortError from user-initiated stop is not an error; keep partial text.
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  text: "Unable to reach the document assistant right now. Please check your connection and try again.",
                  thoughtProcess: "Unable to connect right now.",
                }
              : m
          )
        );
      }
    } finally {
      abortRef.current = null;
      cancelKeyRef.current = null;
      setIsAiThinking(false);
      void refreshQuota();
    }
  };

  // F9: cancel an in-flight stream (client abort + server cancel).
  const stopGenerating = async () => {
    const key = cancelKeyRef.current;
    try {
      if (key) {
        const form = new FormData();
        form.append("cancel_key", key);
        await apiFetch(`${BACKEND_URL}/api/chat/cancel`, { method: "POST", body: form }).catch(() => {});
      }
    } finally {
      abortRef.current?.abort();
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await submitQuestion(inputQuestion);
  };

  // Export handlers
  const handleExportMarkdown = () => {
    if (!currentDoc) return;
    const lines = [
      `# Discussion Report: ${currentDoc.name}`,
      `Generated on ${new Date().toLocaleString()}`,
      `Total Pages: ${currentDoc.totalPages} | Sections: ${currentDoc.ragChunks}`,
      "",
      "---",
      "",
    ];

    chatMessages.forEach((msg) => {
      lines.push(`### ${msg.sender === "user" ? "User" : "PDF Intelligence Assistant"} (${msg.timestamp})`);
      lines.push(msg.text);
      if (msg.citationPills && msg.citationPills.length > 0) {
        lines.push(`*Citations: ${msg.citationPills.map((c) => `${c.tag} (P.${c.page})`).join(", ")}*`);
      }
      lines.push("");
    });

    const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentDoc.name}_Discussion.md`;
    a.click();
    URL.revokeObjectURL(url);
    setExportModalOpen(false);
  };

  const handleExportJSON = () => {
    if (!currentDoc) return;
    const exportData = {
      document: {
        id: currentDoc.id,
        name: currentDoc.name,
        totalPages: currentDoc.totalPages,
        fileSize: currentDoc.fileSize,
      },
      exportedAt: new Date().toISOString(),
      messages: chatMessages,
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentDoc.name}_Chat_History.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportModalOpen(false);
  };

  // Active page data
  const currentPageData =
    currentDoc && currentDoc.pages[activePage]
      ? currentDoc.pages[activePage]
      : {
          pageNumber: activePage,
          title: `Page ${activePage}`,
          text: "",
          paragraphs: ["No text extracted for this page."],
        };

  // Filtered search count (escaped safely for literal terms)
  const searchMatches =
    docSearchQuery.trim() && currentPageData.text
      ? (
          currentPageData.text
            .toLowerCase()
            .match(new RegExp(escapeRegExp(docSearchQuery.trim().toLowerCase()), "g")) || []
        ).length
      : 0;

  return (
    <>
      {/* 1. SIGNED-OUT ACCESS GATE */}
      <Show when="signed-out">
        <div className="min-h-screen bg-[#090d16] flex items-center justify-center p-4 relative overflow-hidden font-body text-slate-100">
          <div className="absolute -top-40 left-1/4 w-[600px] h-[600px] bg-indigo-600/15 rounded-full blur-[140px] pointer-events-none"></div>
          <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[140px] pointer-events-none"></div>

          <div className="max-w-md w-full glass-panel-elevated rounded-3xl p-8 border border-slate-800 text-center relative z-10 shadow-2xl">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-500 via-purple-500 to-cyan-400 mx-auto flex items-center justify-center shadow-lg mb-6">
              <span className="material-symbols-outlined text-white text-3xl">lock</span>
            </div>

            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-950/60 border border-indigo-700/50 text-indigo-300 text-xs font-label-code mb-4">
              <span>PROTECTED WORKSPACE</span>
            </div>

            <h1 className="font-headline-sm text-2xl font-bold text-white mb-2">
              Authentication Required
            </h1>
            <p className="text-sm text-slate-400 mb-8 leading-relaxed">
              The <span className="text-cyan-400 font-medium">/pdf-discuss</span> interactive
              workspace is accessible only to authenticated users. Sign in to view and discuss your
              private documents.
            </p>

            <div className="space-y-3">
              <SignInButton mode="modal">
                <button className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:from-indigo-600 hover:to-purple-700 text-white font-medium text-sm shadow-[0_0_25px_rgba(99,102,241,0.4)] transition-all transform hover:-translate-y-0.5 cursor-pointer">
                  Sign In to Continue
                </button>
              </SignInButton>

              <Link
                href="/"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-sm font-medium transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                <span>Return to Home</span>
              </Link>
            </div>
          </div>
        </div>
      </Show>

      {/* 2. SIGNED-IN AUTHENTICATED WORKSPACE */}
      <Show when="signed-in">
        <div className="min-h-screen h-screen flex flex-col bg-[#090d16] text-slate-100 overflow-hidden font-body selection:bg-indigo-600 selection:text-white">
          {/* TOP APP HEADER */}
          <header className="h-16 flex-shrink-0 bg-[#0c101a]/95 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 flex items-center justify-between z-30">
            {/* Left Brand & Document Selector */}
            <div className="flex items-center gap-4">
              <Link
                href="/"
                className="group flex items-center gap-2.5 text-slate-400 hover:text-white transition-colors"
                title="Return to Landing Page"
              >
                <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 via-purple-500 to-cyan-400 flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                  <span className="material-symbols-outlined text-white text-[18px]">neurology</span>
                </div>
                <span className="hidden sm:inline font-headline-sm font-bold text-sm tracking-tight text-slate-200">
                  PDF Conversation
                </span>
              </Link>

              <span className="text-slate-700 hidden sm:inline">/</span>

              {/* Dynamic Document Dropdown Pill */}
              <div className="relative" ref={docDropdownRef}>
                <button
                  type="button"
                  onClick={() => setDocMenuOpen((open) => !open)}
                  aria-haspopup="menu"
                  aria-expanded={docMenuOpen}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-indigo-400 text-[18px]">
                    description
                  </span>
                  <div className="flex flex-col text-left">
                    <span className="text-xs font-semibold text-slate-100 max-w-[160px] sm:max-w-[220px] truncate">
                      {currentDoc ? currentDoc.name : "No Document Selected"}
                    </span>
                    <span className="text-[10px] text-slate-400 font-label-code">
                      {currentDoc ? `${currentDoc.totalPages} Pages • ${currentDoc.fileSize}` : "Upload a PDF"}
                    </span>
                  </div>
                  <span
                    className={`material-symbols-outlined text-slate-400 text-[16px] transition-transform ${
                      docMenuOpen ? "rotate-180" : ""
                    }`}
                  >
                    expand_more
                  </span>
                </button>

                {/* Dropdown Menu */}
                {docMenuOpen && (
                  <div
                    role="menu"
                    className="absolute top-full left-0 pt-1 w-80 z-50 animate-in fade-in-50"
                  >
                    <div className="bg-slate-900/95 backdrop-blur-xl border border-slate-800 rounded-2xl shadow-2xl p-2">
                      <div className="px-3 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider font-label-code border-b border-slate-800 mb-1">
                        Your Uploaded Documents
                      </div>
                      {documents.length === 0 ? (
                        <div className="p-3 text-center text-xs text-slate-400">
                          No documents indexed yet.
                        </div>
                      ) : (
                        documents.map((doc) => (
                          <div
                            key={doc.id}
                            className={`w-full rounded-xl flex items-center gap-1 pr-1.5 transition-colors ${
                              doc.id === selectedDocId
                                ? "bg-indigo-600/20 text-indigo-200 border border-indigo-500/30"
                                : "hover:bg-slate-800/80 text-slate-300"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                handleSelectDoc(doc.id);
                                setDocMenuOpen(false);
                              }}
                              className="flex-1 min-w-0 text-left p-2.5 flex items-center gap-3 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-indigo-400 text-[20px]">
                                article
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-medium truncate">{doc.name}</div>
                                <div className="text-[10px] text-slate-400 font-label-code">
                                  {doc.totalPages} pages • {doc.fileSize}
                                </div>
                              </div>
                              {doc.id === selectedDocId && (
                                <span className="material-symbols-outlined text-cyan-400 text-[18px]">
                                  check_circle
                                </span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleRequestDeleteDocument(e, doc)}
                              disabled={deletingDocId === doc.id}
                              title={`Delete ${doc.name}`}
                              aria-label={`Delete ${doc.name}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/40 disabled:opacity-40 transition-colors cursor-pointer flex-shrink-0"
                            >
                              <span className="material-symbols-outlined text-[16px]">
                                {deletingDocId === doc.id ? "hourglass_top" : "delete"}
                              </span>
                            </button>
                          </div>
                        ))
                      )}
                      <div className="mt-2 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setDocMenuOpen(false);
                            openUploadOrUpgrade();
                          }}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                            isUploadLocked
                              ? "bg-amber-950/50 hover:bg-amber-950/70 text-amber-300 border border-amber-500/30"
                              : "bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[16px]">
                            {isUploadLocked ? "lock" : "upload_file"}
                          </span>
                          <span>{isUploadLocked ? "Upload Locked (Upgrade)" : "Upload New PDF"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Assistant Status */}
              <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/40 border border-emerald-800/40 text-[11px] font-label-code text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>{backendOnline === false ? "Offline" : "AI Ready"}</span>
              </div>
            </div>

            {/* Center View Switcher */}
            <div className="hidden md:flex items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setViewMode("split")}
                className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "split"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">vertical_split</span>
                <span>Split</span>
              </button>
              <button
                onClick={() => setViewMode("viewer-focus")}
                className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "viewer-focus"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">menu_book</span>
                <span>PDF Only</span>
              </button>
              <button
                onClick={() => setViewMode("chat-focus")}
                className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "chat-focus"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">forum</span>
                <span>Chat Only</span>
              </button>
            </div>

            {/* Right Action Icons & User Profile */}
            <div className="flex items-center gap-2.5">
              {quota && quota.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    setHighlightedPlan(null);
                    setBillingModalOpen(true);
                  }}
                  className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-label-code transition-colors cursor-pointer ${
                    quota.remaining.pdfs === 0 || quota.remaining.questions === 0
                      ? "bg-red-950/40 border-red-700/50 text-red-300 hover:bg-red-950/60"
                      : "bg-slate-900/90 border-slate-800 text-slate-300 hover:border-cyan-500/50"
                  }`}
                  title={`Monthly ${quota.plan.toUpperCase()} quota — PDFs: ${quota.used.pdfs}/${quota.limits.pdfs} (max ${quota.limits.max_pages}p), Questions: ${quota.used.questions}/${quota.limits.questions}, OCR pages: ${quota.used.ocr_pages}/${quota.limits.ocr_pages}, Voice: ${quota.used.tts_plays}/${quota.limits.tts_plays}. Click to manage plan.`}
                >
                  <span className="uppercase text-cyan-400 font-semibold">{quota.plan}</span>
                  <span className="text-slate-600 hidden xl:inline">·</span>
                  <span className="hidden xl:inline">{quota.used.pdfs}/{quota.limits.pdfs} PDFs</span>
                  <span className="text-slate-600 hidden xl:inline">·</span>
                  <span className="hidden xl:inline">{quota.used.questions}/{quota.limits.questions} Qs</span>
                  {quota.plan === "free" && (
                    <span className="ml-1 px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">
                      Upgrade
                    </span>
                  )}
                </button>
              )}

              {/* Upload PDF Button */}
              <button
                onClick={openUploadOrUpgrade}
                title={isUploadLocked ? "Free-tier upload limit reached — Upgrade to upload more PDFs" : "Upload PDF"}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-medium text-xs shadow-md transition-all cursor-pointer ${
                  isUploadLocked
                    ? "bg-amber-950/60 hover:bg-amber-900/60 text-amber-200 border border-amber-500/40"
                    : "bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:from-indigo-600 hover:to-purple-700 text-white"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {isUploadLocked ? "lock" : "upload_file"}
                </span>
                <span className="hidden sm:inline">
                  {isUploadLocked ? "Upload Locked" : "Upload PDF"}
                </span>
              </button>

              {/* Share Button */}
              <button
                onClick={() => setShareModalOpen(true)}
                disabled={!currentDoc}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                title="Share Document Session"
              >
                <span className="material-symbols-outlined text-[18px]">share</span>
              </button>

              {/* Export Briefing Button */}
              <button
                onClick={() => setExportModalOpen(true)}
                disabled={!currentDoc}
                className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                title="Export Conversation"
              >
                <span className="material-symbols-outlined text-[18px]">ios_share</span>
              </button>

              {/* Delete Active Document Button */}
              <button
                type="button"
                onClick={(e) => currentDoc && handleRequestDeleteDocument(e, currentDoc)}
                disabled={!currentDoc || deletingDocId === currentDoc?.id}
                className="p-2 rounded-xl bg-slate-900 hover:bg-red-950/50 text-slate-300 hover:text-red-400 border border-slate-800 hover:border-red-500/40 disabled:opacity-40 transition-colors cursor-pointer"
                title={currentDoc ? `Delete ${currentDoc.name}` : "Delete Document"}
                aria-label="Delete active document"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {currentDoc && deletingDocId === currentDoc.id ? "hourglass_top" : "delete"}
                </span>
              </button>

              {/* User Avatar via Clerk */}
              <div className="ml-1 pl-2 border-l border-slate-800 flex items-center">
                <UserButton />
              </div>
            </div>
          </header>

          {/* MAIN WORKSPACE BODY */}
          <div className="flex-1 flex overflow-hidden relative">
            {/* 2. CENTER PANEL: PDF VIEWER */}
            {viewMode !== "chat-focus" && (
              <main className="flex-1 min-w-0 flex flex-col bg-[#080b12] border-r border-slate-800 relative overflow-hidden">
                {currentDoc ? (
                  <>
                    {/* Toolbar */}
                    <div className="min-h-12 bg-[#0c101a] border-b border-slate-800 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 flex-shrink-0 z-10">
                      {/* Page Navigation */}
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                          disabled={activePage <= 1}
                          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                          title="Previous Page"
                        >
                          <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                        </button>

                        <div className="flex items-center gap-1 text-xs font-label-code text-slate-300">
                          <span>Page</span>
                          <input
                            id="doc-page-number"
                            name="doc-page-number"
                            aria-label="Current page number"
                            type="number"
                            min={1}
                            max={currentDoc.totalPages}
                            value={activePage}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              if (!isNaN(val) && val >= 1 && val <= currentDoc.totalPages) {
                                setActivePage(val);
                              }
                            }}
                            className="w-12 bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-center text-xs text-cyan-300 focus:outline-none focus:border-indigo-500"
                          />
                          <span className="whitespace-nowrap">of {currentDoc.totalPages}</span>
                        </div>

                        <button
                          onClick={() => setActivePage((p) => Math.min(currentDoc.totalPages, p + 1))}
                          disabled={activePage >= currentDoc.totalPages}
                          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                          title="Next Page"
                        >
                          <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                        </button>
                      </div>

                      {/* Search Across Pages */}
                      <div className="relative hidden lg:block min-w-0 flex-1 max-w-[200px]" ref={searchBoxRef}>
                        <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 focus-within:border-indigo-500 rounded-lg px-2.5 py-1 text-xs text-slate-300">
                          <span className="material-symbols-outlined text-slate-400 text-[16px]">
                            search
                          </span>
                          <input
                            ref={searchInputRef}
                            id="doc-search-input"
                            name="doc-search-input"
                            aria-label="Search across document"
                            type="text"
                            placeholder="Search document..."
                            value={docSearchQuery}
                            onFocus={() => {
                              if (searchResults.length > 0) setSearchDropdownOpen(true);
                            }}
                            onChange={(e) => {
                              const nextQuery = e.target.value;
                              setDocSearchQuery(nextQuery);
                              if (nextQuery.trim().length < 2) {
                                setSearchResults([]);
                                setIsSearchingDoc(false);
                                setSearchDropdownOpen(false);
                              }
                            }}
                            className="bg-transparent border-none text-xs text-slate-200 focus:outline-none w-32 xl:w-44 placeholder:text-slate-500"
                          />
                          {isSearchingDoc ? (
                            <span className="w-3 h-3 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                          ) : searchMatches > 0 ? (
                            <span className="text-[10px] font-label-code text-cyan-400">
                              {searchMatches} on page
                            </span>
                          ) : null}
                          {docSearchQuery && (
                            <button
                              type="button"
                              onClick={() => {
                                setDocSearchQuery("");
                                setSearchResults([]);
                                setSearchDropdownOpen(false);
                              }}
                              className="text-slate-400 hover:text-white cursor-pointer"
                              aria-label="Clear search"
                            >
                              <span className="material-symbols-outlined text-[14px]">close</span>
                            </button>
                          )}
                        </div>

                        {searchDropdownOpen && searchResults.length > 0 && (
                          <div className="absolute left-0 top-full mt-1.5 w-80 max-h-72 overflow-y-auto bg-slate-900/95 backdrop-blur-xl border border-slate-800 rounded-2xl shadow-2xl p-2 z-50 space-y-1">
                            <div className="px-2 py-1 text-[10px] font-label-code uppercase tracking-wider text-slate-400 border-b border-slate-800">
                              Matching Pages ({searchResults.length})
                            </div>
                            {searchResults.map((res, rIdx) => (
                              <button
                                key={rIdx}
                                type="button"
                                onClick={() => {
                                  setActivePage(res.page);
                                  setCanvasViewMode("text");
                                  setSearchDropdownOpen(false);
                                }}
                                className="w-full text-left p-2 rounded-xl hover:bg-slate-800/80 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center justify-between text-[10px] font-label-code text-cyan-400 mb-0.5">
                                  <span>Page {res.page}</span>
                                  <span className="text-slate-500">
                                    {Math.round(res.score * 100)}% match
                                  </span>
                                </div>
                                <div className="text-xs text-slate-300 line-clamp-2">
                                  {renderHighlightedText(res.text, docSearchQuery)}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* View Layer Switcher & Zoom */}
                      <div className="flex items-center gap-2">
                        {/* Toggle between PDF Viewer and Readable Text */}
                        <div className="flex items-center bg-slate-900 rounded-lg border border-slate-800 p-0.5">
                          <button
                            type="button"
                            onClick={() => setCanvasViewMode("native")}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                              canvasViewMode === "native"
                                ? "bg-indigo-600 text-white"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                            title="View Original PDF"
                          >
                            PDF View
                          </button>
                          <button
                            type="button"
                            onClick={() => setCanvasViewMode("text")}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                              canvasViewMode === "text"
                                ? "bg-indigo-600 text-white"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                            title="View Extracted Text"
                          >
                            Text View
                          </button>
                        </div>

                        {activePdfBlobUrl ? (
                          <a
                            href={`${activePdfBlobUrl}#page=${activePage}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                            title="Open PDF in new tab"
                            aria-label="Open PDF in new tab"
                          >
                            <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                          </a>
                        ) : (
                          <span
                            className="p-1.5 rounded-lg text-slate-600 cursor-not-allowed"
                            title="Loading PDF..."
                          >
                            <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                          </span>
                        )}

                        {canvasViewMode === "text" && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setZoomLevel((z) => Math.max(60, z - 10))}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Zoom Out"
                            >
                              <span className="material-symbols-outlined text-[18px]">zoom_out</span>
                            </button>
                            <span className="text-xs font-label-code text-slate-400 min-w-[36px] text-center">
                              {zoomLevel}%
                            </span>
                            <button
                              onClick={() => setZoomLevel((z) => Math.min(160, z + 10))}
                              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Zoom In"
                            >
                              <span className="material-symbols-outlined text-[18px]">zoom_in</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Canvas Area */}
                    {canvasViewMode === "native" ? (
                      <div className="flex-1 w-full h-full p-2 bg-[#070a12]">
                        {activePdfBlobUrl ? (
                          <iframe
                            key={`${currentDoc.id}-${activePage}`}
                            src={`${activePdfBlobUrl}#page=${activePage}&view=FitH`}
                            className={`w-full h-full rounded-xl border border-slate-800 shadow-2xl bg-white ${
                              isResizingChat ? "pointer-events-none" : ""
                            }`}
                            title={`PDF Viewer - ${currentDoc.name}`}
                          />
                        ) : (
                          <div className="w-full h-full rounded-xl border border-slate-800 bg-[#0b0f19] flex flex-col items-center justify-center gap-3 text-xs text-slate-400">
                            {pdfBlobError ? (
                              <span>{pdfBlobError}</span>
                            ) : (
                              <>
                                <div className="w-6 h-6 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                                <span>Loading PDF preview...</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center bg-[#070a12]/90">
                        <div
                          style={{
                            transform: `scale(${zoomLevel / 100})`,
                            transformOrigin: "top center",
                          }}
                          className={`w-full max-w-3xl bg-[#0e121d] border border-slate-800/90 rounded-2xl shadow-2xl p-8 sm:p-12 text-slate-200 relative transition-transform duration-150 ${
                            activeCitationJump ? "ring-2 ring-indigo-500 animate-pulse" : ""
                          }`}
                        >
                          {/* Header */}
                          <div className="border-b border-slate-800/80 pb-4 mb-6 flex items-center justify-between text-xs text-slate-500 font-label-code">
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-indigo-400 text-[16px]">
                                picture_as_pdf
                              </span>
                              <span className="truncate max-w-md">{currentDoc.name}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-cyan-400 font-semibold">{currentDoc.category}</span>
                              <span>•</span>
                              <span>Page {activePage}</span>
                            </div>
                          </div>

                          {/* Page Title */}
                          <div className="mb-6">
                            <h2 className="font-headline-sm text-lg font-bold text-slate-100 tracking-tight mb-1">
                              {currentPageData.title || `Page ${activePage}`}
                            </h2>
                          </div>

                          {/* Real Extracted Paragraphs */}
                          <div className="space-y-4 text-sm leading-relaxed text-slate-300 font-body">
                            {currentPageData.paragraphs && currentPageData.paragraphs.length > 0 ? (
                              currentPageData.paragraphs.map((paragraph, idx) => (
                                <div
                                  key={idx}
                                  className="group p-3 rounded-xl hover:bg-slate-900/50 border border-transparent hover:border-slate-800/80 transition-all text-slate-300 relative"
                                >
                                  <p className="whitespace-pre-wrap">
                                    {renderHighlightedText(paragraph, docSearchQuery)}
                                  </p>
                                  {paragraph !== "No text extracted on this page." && (
                                    <div className="mt-2 flex justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const snippet = paragraph.slice(0, 180).replace(/\s+/g, " ").trim();
                                          void submitQuestion(
                                            `Explain this part from Page ${activePage}: "${snippet}"`
                                          );
                                          if (viewMode === "viewer-focus") {
                                            setViewMode("split");
                                          }
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/50 text-[11px] text-indigo-200 hover:text-white cursor-pointer"
                                      >
                                        <span className="material-symbols-outlined text-[13px] text-cyan-400">
                                          auto_awesome
                                        </span>
                                        <span>Explain this</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ))
                            ) : (
                              <div className="p-8 text-center text-slate-500 text-xs font-label-code">
                                No text detected on Page {activePage}.
                              </div>
                            )}
                          </div>

                          {/* Extracted Table (if present on this page) */}
                          {currentPageData.tableData &&
                            currentPageData.tableData.headers.length > 0 && (
                              <div className="mt-8 rounded-xl border border-slate-800 bg-slate-950/70 overflow-hidden">
                                <div className="px-4 py-2 bg-slate-900/90 border-b border-slate-800 text-[11px] font-label-code text-cyan-300 flex items-center gap-1.5">
                                  <span className="material-symbols-outlined text-[15px]">
                                    table_chart
                                  </span>
                                  <span>Extracted Table</span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead>
                                      <tr className="border-b border-slate-800 bg-slate-900/50 text-slate-200">
                                        {currentPageData.tableData.headers.map((header, hIdx) => (
                                          <th key={hIdx} className="px-3 py-2 font-semibold">
                                            {header}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-800/70 text-slate-300">
                                      {currentPageData.tableData.rows.map((row, rIdx) => (
                                        <tr key={rIdx} className="hover:bg-slate-900/40">
                                          {currentPageData.tableData!.headers.map((_, cIdx) => (
                                            <td key={cIdx} className="px-3 py-2">
                                              {row[cIdx] ?? ""}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}

                          {/* Dynamic Footer */}
                          <div className="mt-12 pt-6 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 font-label-code">
                            <span>{currentDoc.name}</span>
                            <span>PAGE {activePage} OF {currentDoc.totalPages}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  /* Empty State: No Document Uploaded Yet */
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#070a12]/90">
                    <div className="max-w-md p-8 glass-panel-elevated rounded-3xl border border-slate-800 text-center shadow-2xl">
                      <div className="w-16 h-16 rounded-2xl bg-indigo-950/70 border border-indigo-700/50 mx-auto flex items-center justify-center text-indigo-400 mb-4 shadow-lg">
                        <span className="material-symbols-outlined text-3xl">upload_file</span>
                      </div>
                      <h2 className="font-headline-sm text-lg font-bold text-slate-100 mb-2">
                        No Document Loaded
                      </h2>
                      <p className="text-xs text-slate-400 mb-6 leading-relaxed">
                        Upload any PDF to read its pages, explore key details, and ask questions in real time.
                      </p>
                      <button
                        onClick={openUploadOrUpgrade}
                        className={`w-full py-3 px-6 rounded-xl font-medium text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 ${
                          isUploadLocked
                            ? "bg-amber-950/60 hover:bg-amber-900/60 text-amber-200 border border-amber-500/40"
                            : "bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:from-indigo-600 hover:to-purple-700 text-white"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          {isUploadLocked ? "lock" : "cloud_upload"}
                        </span>
                        <span>
                          {isUploadLocked ? "Upload Locked — Upgrade Plan" : "Upload Your PDF"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </main>
            )}

            {/* 3. RIGHT PANEL: PDF DISCUSS & AI CHAT */}
            {viewMode !== "viewer-focus" && (
              <ChatWindow
                viewMode={viewMode}
                chatWidth={chatWidth}
                isResizingChat={isResizingChat}
                chatSectionRef={chatSectionRef}
                onStartResize={startResizeChat}
                documents={documents}
                currentDoc={currentDoc}
                activeChatDocIds={activeChatDocIds}
                isMultiDocChat={isMultiDocChat}
                onChangeCompareDocIds={setCompareDocIds}
                backendOnline={backendOnline}
                isAiThinking={isAiThinking}
                isProcessingDoc={isProcessingDoc || currentDoc?.status === "indexing"}
                processingPercent={processingPercent}
                processingText={processingText}
                isChatLocked={isChatLocked}
                onOpenUpgrade={() => {
                  setHighlightedPlan("plus");
                  setBillingModalOpen(true);
                }}
                chatMessages={chatMessages}
                inputQuestion={inputQuestion}
                onInputChange={setInputQuestion}
                onSubmitQuestion={submitQuestion}
                onSendMessage={handleSendMessage}
                onStopGenerating={stopGenerating}
                onClearChat={async () => {
                  setChatMessages([]);
                  if (chatScopeKey) {
                    await apiFetch(
                      `${BACKEND_URL}/api/chats?doc_ids=${encodeURIComponent(chatScopeKey)}`,
                      { method: "DELETE" }
                    ).catch(() => {});
                  }
                }}
                activePage={activePage}
                onCitationClick={handleCitationClick}
                onSendFeedback={(msgId, rating) => {
                  const form = new FormData();
                  form.append("scope_key", chatScopeKey);
                  form.append("message_id", msgId);
                  form.append("rating", rating);
                  apiFetch(`${BACKEND_URL}/api/chat/feedback`, {
                    method: "POST",
                    body: form,
                  }).catch(() => {});
                }}
                voiceSupported={voiceSupported}
                isListening={isListening}
                onToggleVoiceInput={handleToggleVoiceInput}
                speakingMsgId={speakingMsgId}
                loadingVoiceMsgId={loadingVoiceMsgId}
                onSpeakAnswer={handleSpeakAnswer}
                userFirstName={user?.firstName}
                messagesEndRef={messagesEndRef}
                chatInputRef={chatInputRef}
              />
            )}
          </div>

          <UploadModal
            open={uploadModalOpen}
            isUploading={isUploading}
            uploadError={uploadError}
            uploadProgressPercent={uploadProgressPercent}
            uploadProgressText={uploadProgressText}
            fileInputRef={fileInputRef}
            pendingProtectedFile={pendingProtectedFile}
            pdfPassword={pdfPassword}
            onPdfPasswordChange={setPdfPassword}
            onSubmitProtectedFile={() => {
              if (pendingProtectedFile && pdfPassword.trim()) {
                void handleRealUpload(pendingProtectedFile, pdfPassword.trim());
              }
            }}
            onClearProtectedFile={() => {
              setPendingProtectedFile(null);
              setPdfPassword("");
              setUploadError(null);
            }}
            onClose={() => {
              setUploadModalOpen(false);
              setPendingProtectedFile(null);
              setPdfPassword("");
              setUploadError(null);
            }}
            onFileSelected={(file) => void handleRealUpload(file)}
            onOpenUpgrade={() => {
              setUploadModalOpen(false);
              setHighlightedPlan("plus");
              setBillingModalOpen(true);
            }}
          />

          <ShareModal
            open={shareModalOpen}
            doc={currentDoc}
            copiedLink={copiedLink}
            onCopyLink={(url) => {
              if (typeof window !== "undefined") {
                navigator.clipboard.writeText(url);
                setCopiedLink(true);
                setTimeout(() => setCopiedLink(false), 2000);
              }
            }}
            onClose={() => setShareModalOpen(false)}
          />

          <ExportModal
            open={exportModalOpen}
            doc={currentDoc}
            onExportMarkdown={handleExportMarkdown}
            onExportJSON={handleExportJSON}
            onClose={() => setExportModalOpen(false)}
          />

          <DeleteConfirmModal
            doc={deleteConfirmDoc}
            deletingDocId={deletingDocId}
            onCancel={() => setDeleteConfirmDoc(null)}
            onConfirm={handleConfirmDeleteDocument}
          />

          <BillingModal
            open={billingModalOpen}
            onClose={() => setBillingModalOpen(false)}
            quota={quota}
            backendUrl={BACKEND_URL}
            apiFetch={apiFetch}
            onQuotaUpdated={(updated) => setQuota(updated)}
            highlightedPlan={highlightedPlan}
          />

          <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        </div>
      </Show>
    </>
  );
}
