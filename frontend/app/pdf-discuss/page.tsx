"use client";

import { useState, useRef, useEffect, useSyncExternalStore, useCallback } from "react";
import Link from "next/link";
import { Show, SignInButton, UserButton, useAuth, useUser } from "@clerk/nextjs";
import FormattedMessage from "../components/FormattedMessage";

// Dynamic Document Definition
interface DocumentPage {
  pageNumber: number;
  title: string;
  text: string;
  paragraphs: string[];
  tableData?: { headers: string[]; rows: string[][] } | null;
  width?: number;
  height?: number;
  highlightTag?: string;
  highlightText?: string;
}

interface DocumentData {
  id: string;
  name: string;
  category: string;
  executiveSummary?: string;
  keyTakeaways?: string[];
  totalPages: number;
  fileSize: string;
  uploadDate: string;
  status: "ready" | "indexing";
  ragChunks: number;
  confidence: string;
  pages: { [key: number]: DocumentPage };
  samplePrompts: string[];
}

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
  citationPills?: {
    tag: string;
    page: number;
    docId?: string;
    docName?: string;
    textExcerpt: string;
  }[];
  thoughtProcess?: string;
}

interface SearchResult {
  text: string;
  page: number;
  section: string;
  score: number;
}

interface ApiPagePayload {
  title?: string;
  text?: string;
  paragraphs?: string[];
  tableData?: { headers: string[]; rows: string[][] } | null;
}

interface ApiDocumentPayload {
  id: string;
  name: string;
  category?: string;
  executiveSummary?: string;
  keyTakeaways?: string[];
  totalPages?: number;
  fileSize?: string;
  ragChunks?: number;
  confidence?: string;
  samplePrompts?: string[];
  pages?: Record<string, ApiPagePayload>;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedText(text: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark key={idx} className="bg-amber-400/30 text-amber-100 px-0.5 rounded">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function mapApiDocument(d: ApiDocumentPayload, uploadDateLabel = "Uploaded File"): DocumentData {
  return {
    id: d.id,
    name: d.name,
    category: d.category || "Uploaded PDF",
    executiveSummary: d.executiveSummary || "",
    keyTakeaways: Array.isArray(d.keyTakeaways) ? d.keyTakeaways : [],
    totalPages: d.totalPages || 1,
    fileSize: d.fileSize || "1.0 MB",
    uploadDate: uploadDateLabel,
    status: "ready",
    ragChunks: d.ragChunks ?? 0,
    // Confidence is real (retrieval-based) or unknown — never a fabricated 99.8%.
    confidence: d.confidence ? String(d.confidence) : "Not measured",
    samplePrompts: d.samplePrompts || [
      "Summarize the key findings of this document",
      "What are the main numbers, figures, or dates?",
      "Extract critical obligations, conditions, or risk factors",
    ],
    pages: Object.fromEntries(
      Object.entries(d.pages || {}).map(([k, p]) => [
        Number(k),
        {
          pageNumber: Number(k),
          title: p.title || `Page ${k}`,
          text: p.text || "",
          paragraphs:
            p.paragraphs && p.paragraphs.length > 0
              ? p.paragraphs
              : p.text
              ? [p.text]
              : ["No text extracted on this page."],
          tableData: p.tableData || null,
          highlightTag: `Ref: P.${k}`,
          highlightText: p.text ? p.text.slice(0, 80) : undefined,
        },
      ])
    ),
  };
}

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

  // Modals & Upload
  const [uploadModalOpen, setUploadModalOpen] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgressText, setUploadProgressText] = useState<string>("");
  const [uploadError, setUploadError] = useState<string | null>(null);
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
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [expandedSourcesMsgId, setExpandedSourcesMsgId] = useState<string | null>(null);
  const [compareDocIds, setCompareDocIds] = useState<string[]>([]);
  const [compareMenuOpen, setCompareMenuOpen] = useState<boolean>(false);
  const compareMenuRef = useRef<HTMLDivElement>(null);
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
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const msgSeqRef = useRef<number>(1);
  // Cancellation (F9): stop an in-flight stream.
  const abortRef = useRef<AbortController | null>(null);
  const cancelKeyRef = useRef<string | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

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
  }, [currentDoc, apiFetch]);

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
        if (!res.ok || ignore) return;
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
        // Backend not reached, documents remain empty
      }
    };

    void loadDocuments();
    return () => {
      ignore = true;
    };
  }, [apiFetch]);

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
    void checkHealth();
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
        if (!res.ok || ignore) return;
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
  }, [docSearchQuery, currentDoc, apiFetch]);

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
        if (!res.ok || ignore) return;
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
  }, [chatScopeKey, apiFetch]);

  // Close multi-PDF selector on outside click
  useEffect(() => {
    if (!compareMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (compareMenuRef.current && !compareMenuRef.current.contains(event.target as Node)) {
        setCompareMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [compareMenuOpen]);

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
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utterance);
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
      ttsCacheRef.current.set(msgId, objectUrl);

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
      onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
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
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInputQuestion((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
        chatInputRef.current?.focus();
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    speechRecRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  // Switch document
  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    setCompareDocIds([]);
    setActivePage(1);
    setExpandedSourcesMsgId(null);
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
    } catch {
      alert("Could not delete the document. Please try again.");
    } finally {
      setDeletingDocId(null);
    }
  };

  // Real Upload Handler
  const handleRealUpload = async (file: File) => {
    if (isUploading) return;
    if (!file || !file.name.toLowerCase().endsWith(".pdf")) {
      setUploadError("Please choose a valid PDF (.pdf) file.");
      return;
    }

    setUploadError(null);
    setIsUploading(true);
    setUploadProgressText("Reading your PDF and preparing it for questions...");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await apiFetch(`${BACKEND_URL}/api/documents/upload`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(
          errData?.detail || "We could not process this PDF right now. Please try again."
        );
      }

      const data = await res.json();
      if (data.status === "success" && data.document) {
        const newDoc = mapApiDocument(data.document as ApiDocumentPayload, "Just now");

        setDocuments((prev) => [newDoc, ...prev]);
        setSelectedDocId(newDoc.id);
        setActivePage(1);
        setCanvasViewMode("native");
        if (viewMode === "chat-focus") {
          setViewMode("split");
        }
        setChatMessages([]);
        setUploadModalOpen(false);
      }
    } catch (err: unknown) {
      const errMessage = err instanceof Error ? err.message : "";
      const friendlyMessage =
        errMessage && !errMessage.toLowerCase().includes("failed to fetch")
          ? errMessage
          : "Could not reach the document service right now. Please check your connection and try again.";
      setUploadError(friendlyMessage);
    } finally {
      setIsUploading(false);
      setUploadProgressText("");
    }
  };

  // Real Streaming Chat Handler
  const submitQuestion = async (questionText: string) => {
    if (!questionText.trim() || isAiThinking || !currentDoc) return;

    const userText = questionText.trim();
    setInputQuestion("");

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
                            setUploadModalOpen(true);
                          }}
                          className="w-full py-2 px-3 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]">upload_file</span>
                          <span>Upload New PDF</span>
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
              {/* Upload PDF Button */}
              <button
                onClick={() => {
                  setUploadError(null);
                  setUploadModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:from-indigo-600 hover:to-purple-700 text-white font-medium text-xs shadow-md transition-all cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">upload_file</span>
                <span className="hidden sm:inline">Upload PDF</span>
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
            {/* 1. LEFT SIDEBAR */}
            {viewMode !== "chat-focus" && (
              <aside
                className={`bg-[#0c101a] border-r border-slate-800 flex flex-col transition-all duration-300 z-20 ${
                  sidebarOpen ? "w-64" : "w-12"
                }`}
              >
                {/* Sidebar Header & Toggle */}
                <div className="h-12 border-b border-slate-800 px-3 flex items-center justify-between">
                  {sidebarOpen ? (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setSidebarTab("thumbnails")}
                        className={`text-xs font-medium px-2 py-1 rounded-md transition-colors cursor-pointer ${
                          sidebarTab === "thumbnails"
                            ? "bg-slate-800 text-white font-semibold"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        Pages
                      </button>
                      <button
                        onClick={() => setSidebarTab("outline")}
                        className={`text-xs font-medium px-2 py-1 rounded-md transition-colors cursor-pointer ${
                          sidebarTab === "outline"
                            ? "bg-slate-800 text-white font-semibold"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        Outline
                      </button>
                      <button
                        onClick={() => setSidebarTab("metadata")}
                        className={`text-xs font-medium px-2 py-1 rounded-md transition-colors cursor-pointer ${
                          sidebarTab === "metadata"
                            ? "bg-slate-800 text-white font-semibold"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        Stats
                      </button>
                    </div>
                  ) : null}

                  <button
                    onClick={() => setSidebarOpen(!sidebarOpen)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors mx-auto cursor-pointer"
                    title={sidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {sidebarOpen ? "keyboard_double_arrow_left" : "keyboard_double_arrow_right"}
                    </span>
                  </button>
                </div>

                {/* Sidebar Content */}
                {sidebarOpen && (
                  <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {!currentDoc ? (
                      <div className="p-4 text-center text-xs text-slate-500">
                        Upload a PDF to view page thumbnails and outline.
                      </div>
                    ) : (
                      <>
                        {/* THUMBNAILS TAB */}
                        {sidebarTab === "thumbnails" && (
                          <div className="grid grid-cols-2 gap-2.5">
                            {Array.from({ length: currentDoc.totalPages }, (_, i) => {
                              const pageNum = i + 1;
                              const isCurrent = pageNum === activePage;
                              const hasCitation = currentDoc.pages[pageNum]?.highlightTag;

                              return (
                                <button
                                  key={pageNum}
                                  onClick={() => {
                                    setActivePage(pageNum);
                                  }}
                                  className={`p-2 rounded-xl flex flex-col items-center justify-between h-28 border text-left transition-all cursor-pointer relative overflow-hidden group ${
                                    isCurrent
                                      ? "bg-indigo-950/40 border-indigo-500 shadow-[0_0_15px_rgba(99,102,241,0.2)]"
                                      : "bg-slate-900/60 border-slate-800/80 hover:border-slate-700 hover:bg-slate-800/40"
                                  }`}
                                >
                                  {/* Simulated Line View */}
                                  <div className="w-full space-y-1.5 opacity-60 group-hover:opacity-100 transition-opacity">
                                    <div className="h-1 bg-slate-600 rounded-full w-3/4"></div>
                                    <div className="h-1 bg-slate-700 rounded-full w-full"></div>
                                    <div className="h-1 bg-slate-700 rounded-full w-5/6"></div>
                                    {hasCitation && (
                                      <div className="h-1 bg-amber-400/80 rounded-full w-full"></div>
                                    )}
                                    <div className="h-1 bg-slate-700 rounded-full w-4/6"></div>
                                  </div>

                                  <div className="w-full flex items-center justify-between text-[10px] font-label-code text-slate-400 mt-2">
                                    <span>P. {pageNum}</span>
                                    {hasCitation && (
                                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* OUTLINE TAB (Generated Dynamically from Extracted Headings) */}
                        {sidebarTab === "outline" && (
                          <div className="space-y-1">
                            <div className="text-[10px] uppercase tracking-wider text-slate-500 font-label-code px-2 py-1">
                              Document Sections
                            </div>
                            {Object.entries(currentDoc.pages).map(([pStr, pageData]) => {
                              const pNum = Number(pStr);
                              return (
                                <button
                                  key={pNum}
                                  onClick={() => {
                                    setActivePage(pNum);
                                  }}
                                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                                    activePage === pNum
                                      ? "bg-indigo-600/20 text-indigo-300 font-medium"
                                      : "text-slate-300 hover:bg-slate-800/80"
                                  }`}
                                >
                                  <span className="truncate pr-2">{pageData.title || `Page ${pNum}`}</span>
                                  <span className="text-[10px] font-label-code text-slate-500 flex-shrink-0">
                                    p.{pNum}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* METADATA TAB (Real File Details) */}
                        {sidebarTab === "metadata" && (
                          <div className="space-y-3 p-1">
                            <div className="bg-slate-900/80 border border-slate-800 p-3 rounded-xl space-y-2">
                              <div className="text-xs font-semibold text-slate-200">
                                Document Metadata
                              </div>
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>Filename</span>
                                <span className="font-label-code text-slate-200 truncate max-w-[120px]">
                                  {currentDoc.name}
                                </span>
                              </div>
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>Total Pages</span>
                                <span className="font-label-code text-slate-200">
                                  {currentDoc.totalPages}
                                </span>
                              </div>
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>File Size</span>
                                <span className="font-label-code text-slate-200">
                                  {currentDoc.fileSize}
                                </span>
                              </div>
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>Indexed Sections</span>
                                <span className="font-label-code text-cyan-400">
                                  {currentDoc.ragChunks}
                                </span>
                              </div>
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>Status</span>
                                <span className="font-label-code text-purple-300">
                                  Search Ready
                                </span>
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </aside>
            )}

            {/* 2. CENTER PANEL: PDF VIEWER */}
            {viewMode !== "chat-focus" && (
              <main className="flex-1 flex flex-col bg-[#080b12] border-r border-slate-800 relative overflow-hidden">
                {currentDoc ? (
                  <>
                    {/* Toolbar */}
                    <div className="h-12 bg-[#0c101a] border-b border-slate-800 px-4 flex items-center justify-between flex-shrink-0 z-10">
                      {/* Page Navigation */}
                      <div className="flex items-center gap-2">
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
                          <span>of {currentDoc.totalPages}</span>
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
                      <div className="relative hidden lg:block" ref={searchBoxRef}>
                        <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-800 focus-within:border-indigo-500 rounded-lg px-2.5 py-1 text-xs text-slate-300">
                          <span className="material-symbols-outlined text-slate-400 text-[16px]">
                            search
                          </span>
                          <input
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
                            className="w-full h-full rounded-xl border border-slate-800 shadow-2xl bg-white"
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
                        onClick={() => setUploadModalOpen(true)}
                        className="w-full py-3 px-6 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:from-indigo-600 hover:to-purple-700 text-white font-medium text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        <span className="material-symbols-outlined text-[18px]">cloud_upload</span>
                        <span>Upload Your PDF</span>
                      </button>
                    </div>
                  </div>
                )}
              </main>
            )}

            {/* 3. RIGHT PANEL: PDF DISCUSS & AI CHAT */}
            {viewMode !== "viewer-focus" && (
              <section
                className={`flex flex-col bg-[#0b0f19] transition-all duration-300 z-10 ${
                  viewMode === "chat-focus" ? "flex-1" : "w-full md:w-[480px] lg:w-[540px] xl:w-[600px]"
                }`}
              >
                {/* Header */}
                <div className="h-12 bg-[#0c101a] border-b border-slate-800 px-4 flex items-center justify-between flex-shrink-0 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse flex-shrink-0"></div>
                    <span className="font-headline-sm text-xs font-bold text-slate-100 truncate max-w-[180px]">
                      {isMultiDocChat
                        ? `${activeChatDocIds.length} PDFs Selected`
                        : currentDoc
                        ? currentDoc.name
                        : "Document Assistant"}
                    </span>
                    <span className="text-[10px] font-label-code px-2 py-0.5 rounded-full bg-indigo-950/60 border border-indigo-700/40 text-indigo-300 flex-shrink-0">
                      {backendOnline === false ? "Offline" : "AI Ready"}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {documents.length > 1 && (
                      <div className="relative" ref={compareMenuRef}>
                        <button
                          type="button"
                          onClick={() => setCompareMenuOpen((open) => !open)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                            isMultiDocChat
                              ? "bg-indigo-600/25 border-indigo-500/50 text-indigo-200"
                              : "bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white"
                          }`}
                          title="Select multiple PDFs to ask across documents"
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            library_books
                          </span>
                          <span>
                            {isMultiDocChat ? `${activeChatDocIds.length} PDFs` : "Compare PDFs"}
                          </span>
                        </button>

                        {compareMenuOpen && (
                          <div className="absolute right-0 top-full mt-1.5 w-72 bg-slate-900/95 backdrop-blur-xl border border-slate-800 rounded-2xl shadow-2xl p-2 z-50 space-y-1">
                            <div className="px-2 py-1 flex items-center justify-between border-b border-slate-800 mb-1">
                              <span className="text-[10px] font-label-code uppercase tracking-wider text-slate-400">
                                Chat Scope
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setCompareDocIds(documents.map((d) => d.id));
                                }}
                                className="text-[10px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
                              >
                                Select All
                              </button>
                            </div>
                            {documents.map((doc) => {
                              const checked = activeChatDocIds.includes(doc.id);
                              return (
                                <button
                                  key={doc.id}
                                  type="button"
                                  onClick={() => {
                                    setCompareDocIds((prev) => {
                                      const base =
                                        prev.length > 0
                                          ? prev
                                          : currentDoc
                                          ? [currentDoc.id]
                                          : [];
                                      if (base.includes(doc.id)) {
                                        const next = base.filter((id) => id !== doc.id);
                                        return next.length > 0 ? next : [doc.id];
                                      }
                                      return [...base, doc.id];
                                    });
                                  }}
                                  className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-slate-800/80 flex items-center gap-2 text-xs text-slate-200 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[16px] text-indigo-400">
                                    {checked ? "check_box" : "check_box_outline_blank"}
                                  </span>
                                  <span className="truncate flex-1">{doc.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {chatMessages.length > 0 && (
                      <span className="hidden sm:inline text-[11px] font-label-code text-slate-500 mr-1">
                        {Math.ceil(chatMessages.length / 2)}{" "}
                        {Math.ceil(chatMessages.length / 2) === 1 ? "question" : "questions"}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        setChatMessages([]);
                        setExpandedSourcesMsgId(null);
                        if (chatScopeKey) {
                          await apiFetch(
                            `${BACKEND_URL}/api/chats?doc_ids=${encodeURIComponent(chatScopeKey)}`,
                            { method: "DELETE" }
                          ).catch(() => {});
                        }
                      }}
                      disabled={chatMessages.length === 0 || isAiThinking}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                      title="Start a new conversation"
                    >
                      <span className="material-symbols-outlined text-[15px]">restart_alt</span>
                      <span>New Chat</span>
                    </button>
                  </div>
                </div>

                {/* Suggested Follow-up Chips (once chat starts) */}
                {currentDoc && currentDoc.samplePrompts && chatMessages.length > 0 && (
                  <div className="px-4 py-2 bg-[#090d16]/80 border-b border-slate-800/60 overflow-x-auto flex items-center gap-2 no-scrollbar">
                    <span className="text-[10px] font-label-code text-slate-500 uppercase tracking-wider flex-shrink-0">
                      Quick ask:
                    </span>
                    {currentDoc.samplePrompts.map((prompt, pIdx) => (
                      <button
                        key={pIdx}
                        type="button"
                        onClick={() => {
                          setInputQuestion(prompt);
                          chatInputRef.current?.focus();
                        }}
                        className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/50 text-[11px] text-slate-300 hover:text-white whitespace-nowrap transition-colors flex-shrink-0 cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                {/* Conversation Feed */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
                  {chatMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center p-4 sm:p-6 text-slate-400">
                      <div className="w-full max-w-md space-y-4">
                        <div className="text-center">
                          <div className="w-12 h-12 rounded-2xl bg-indigo-950/60 border border-indigo-700/40 mx-auto flex items-center justify-center text-indigo-400 mb-3 shadow-lg">
                            <span className="material-symbols-outlined text-2xl">neurology</span>
                          </div>
                          {currentDoc && (
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-[10px] font-label-code text-cyan-300 mb-2">
                              {currentDoc.category}
                            </span>
                          )}
                          <h2 className="font-headline-sm text-base font-semibold text-slate-100 mb-1">
                            {currentDoc ? `Ask about ${currentDoc.name}` : "No Document Selected"}
                          </h2>
                          <p className="text-xs text-slate-400">
                            {currentDoc
                              ? "Choose a starter question below or type your own to get clear answers with page links."
                              : "Upload a PDF to start reading and asking questions."}
                          </p>
                        </div>

                        {currentDoc &&
                          currentDoc.executiveSummary &&
                          !currentDoc.executiveSummary.startsWith("This document contains") && (
                            <div className="rounded-2xl p-3.5 bg-slate-900/70 border border-slate-800/90 text-left space-y-1.5">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-300">
                                <span className="material-symbols-outlined text-[15px]">
                                  summarize
                                </span>
                                <span>Document Summary</span>
                              </div>
                              <p className="text-xs text-slate-300 leading-relaxed">
                                {currentDoc.executiveSummary}
                              </p>
                            </div>
                          )}

                        {currentDoc && currentDoc.samplePrompts && (
                          <div className="space-y-2">
                            <div className="text-[10px] font-label-code text-slate-500 uppercase tracking-wider px-1">
                              Suggested Questions
                            </div>
                            {currentDoc.samplePrompts.map((prompt, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => submitQuestion(prompt)}
                                className="w-full text-left px-3.5 py-2.5 rounded-xl bg-slate-900/80 hover:bg-indigo-950/50 border border-slate-800 hover:border-indigo-500/50 text-xs text-slate-200 flex items-center justify-between gap-2 transition-all cursor-pointer group"
                              >
                                <span className="line-clamp-2">{prompt}</span>
                                <span className="material-symbols-outlined text-[16px] text-indigo-400 group-hover:translate-x-0.5 transition-transform flex-shrink-0">
                                  arrow_forward
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    chatMessages.map((msg, msgIdx) => {
                      const isUser = msg.sender === "user";
                      const sourcesOpen = expandedSourcesMsgId === msg.id;
                      const prevUserPrompt = !isUser
                        ? [...chatMessages.slice(0, msgIdx)]
                            .reverse()
                            .find((m) => m.sender === "user")?.text
                        : undefined;

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isUser ? "items-end" : "items-start"
                          } space-y-1.5`}
                        >
                          {/* Sender & Timestamp Header */}
                          <div className="flex items-center justify-between w-full px-1">
                            {isUser ? (
                              <div className="ml-auto flex items-center gap-2 text-[11px] font-label-code text-slate-400">
                                <span>{msg.timestamp}</span>
                                <span>•</span>
                                <span className="font-semibold text-slate-200">
                                  {user?.firstName || "You"}
                                </span>
                                <span className="w-5 h-5 rounded-full bg-indigo-600/80 text-white text-[10px] font-bold flex items-center justify-center">
                                  {(user?.firstName?.[0] || "Y").toUpperCase()}
                                </span>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between w-full">
                                <div className="flex items-center gap-2 text-[11px] font-label-code text-slate-400">
                                  <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-indigo-500 to-cyan-400 text-white flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[13px]">
                                      auto_awesome
                                    </span>
                                  </span>
                                  <span className="font-semibold text-slate-200">
                                    Document Assistant
                                  </span>
                                  <span>•</span>
                                  <span>{msg.timestamp}</span>
                                </div>

                                {msg.text && (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleSpeakAnswer(msg.id, msg.text)}
                                      disabled={loadingVoiceMsgId === msg.id}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-label-code text-slate-400 hover:text-white hover:bg-slate-800/80 disabled:opacity-60 transition-colors cursor-pointer"
                                      title={
                                        loadingVoiceMsgId === msg.id
                                          ? "Preparing natural voice..."
                                          : speakingMsgId === msg.id
                                          ? "Stop reading"
                                          : "Listen with natural voice"
                                      }
                                    >
                                      <span className="material-symbols-outlined text-[13px]">
                                        {loadingVoiceMsgId === msg.id
                                          ? "hourglass_top"
                                          : speakingMsgId === msg.id
                                          ? "stop_circle"
                                          : "volume_up"}
                                      </span>
                                      <span>
                                        {loadingVoiceMsgId === msg.id
                                          ? "Loading..."
                                          : speakingMsgId === msg.id
                                          ? "Stop"
                                          : "Listen"}
                                      </span>
                                    </button>
                                    {prevUserPrompt && (
                                      <button
                                        type="button"
                                        onClick={() => submitQuestion(prevUserPrompt)}
                                        disabled={isAiThinking}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-label-code text-slate-400 hover:text-white hover:bg-slate-800/80 disabled:opacity-40 transition-colors cursor-pointer"
                                        title="Regenerate answer"
                                      >
                                        <span className="material-symbols-outlined text-[13px]">
                                          refresh
                                        </span>
                                        <span>Regenerate</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(msg.text);
                                        setCopiedMsgId(msg.id);
                                        setTimeout(() => setCopiedMsgId(null), 2000);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-label-code text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                                      title="Copy answer"
                                    >
                                      <span className="material-symbols-outlined text-[13px]">
                                        {copiedMsgId === msg.id ? "check" : "content_copy"}
                                      </span>
                                      <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Message Bubble / Card */}
                          <div
                            className={`rounded-2xl p-4 ${
                              isUser
                                ? "max-w-[85%] bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-tr-sm shadow-md text-xs sm:text-sm leading-relaxed"
                                : "w-full glass-panel-elevated border border-slate-800/90 text-slate-200 rounded-tl-sm shadow-xl"
                            }`}
                          >
                            {msg.text ? (
                              isUser ? (
                                <div className="whitespace-pre-line">{msg.text}</div>
                              ) : (
                                <FormattedMessage
                                  text={msg.text}
                                  onPageClick={(page) => handleCitationClick(page, `Page ${page}`)}
                                />
                              )
                            ) : !isUser && isAiThinking ? (
                              <div className="flex items-center gap-2.5 text-xs text-slate-300">
                                <div className="w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin"></div>
                                <span>Reading your document...</span>
                              </div>
                            ) : null}

                            {/* Friendly Sources Footer */}
                            {!isUser && msg.citationPills && msg.citationPills.length > 0 && (
                              <div className="mt-3.5 pt-3 border-t border-slate-800/80 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap gap-1.5 items-center">
                                    <span className="text-[10px] font-label-code text-slate-400 uppercase tracking-wider mr-0.5">
                                      Sources:
                                    </span>
                                    {msg.citationPills.map((cit, cIdx) => (
                                      <button
                                        key={cIdx}
                                        type="button"
                                        onClick={() => handleCitationClick(cit.page, cit.tag, cit.docId)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-700/60 hover:border-indigo-400 text-indigo-200 hover:text-white text-[11px] font-label-code transition-all cursor-pointer shadow-sm group"
                                        title={`Jump to ${cit.docName ? `${cit.docName} ` : ""}Page ${cit.page}`}
                                      >
                                        <span className="material-symbols-outlined text-[13px] text-cyan-400 group-hover:scale-110 transition-transform">
                                          find_in_page
                                        </span>
                                        <span>{cit.tag}</span>
                                      </button>
                                    ))}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedSourcesMsgId(sourcesOpen ? null : msg.id)
                                    }
                                    className="text-[10px] font-label-code text-slate-400 hover:text-cyan-300 flex items-center gap-0.5 transition-colors cursor-pointer"
                                  >
                                    <span>{sourcesOpen ? "Hide excerpts" : "View excerpts"}</span>
                                    <span className="material-symbols-outlined text-[14px]">
                                      {sourcesOpen ? "expand_less" : "expand_more"}
                                    </span>
                                  </button>
                                </div>

                                {sourcesOpen && (
                                  <div className="space-y-1.5 pt-1">
                                    {msg.citationPills.map((cit, cIdx) => (
                                      <button
                                        key={cIdx}
                                        type="button"
                                        onClick={() => handleCitationClick(cit.page, cit.tag, cit.docId)}
                                        className="w-full text-left p-2.5 rounded-xl bg-slate-950/70 hover:bg-slate-900 border border-slate-800/80 transition-colors cursor-pointer"
                                      >
                                        <div className="text-[10px] font-label-code text-cyan-400 mb-0.5">
                                          {cit.docName ? `${cit.docName} • Page ${cit.page}` : cit.tag}
                                        </div>
                                        <div className="text-[11px] text-slate-300 line-clamp-2">
                                          {cit.textExcerpt}
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Input Bar */}
                <div className="p-3.5 sm:p-4 bg-[#0c101a] border-t border-slate-800">
                  <form onSubmit={handleSendMessage} className="relative flex flex-col space-y-2">
                    <div className="relative rounded-2xl bg-slate-900/90 border border-slate-800 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition-all p-3">
                      <textarea
                        ref={chatInputRef}
                        id="chat-question-input"
                        name="chat-question-input"
                        aria-label="Ask a question about your PDF"
                        value={inputQuestion}
                        onChange={(e) => setInputQuestion(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                        disabled={!currentDoc}
                        rows={2}
                        placeholder={
                          currentDoc
                            ? `Ask a question about ${currentDoc.name}...`
                            : "Upload a PDF above to start asking questions..."
                        }
                        className="w-full bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none disabled:opacity-50"
                      />

                      <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {currentDoc && (
                            <button
                              type="button"
                              onClick={() => {
                                setInputQuestion((q) =>
                                  q.trim()
                                    ? `${q.trim()} (on Page ${activePage}) `
                                    : `Explain what is on Page ${activePage}`
                                );
                                chatInputRef.current?.focus();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-800/70 hover:bg-slate-800 text-[11px] flex items-center gap-1 transition-colors cursor-pointer text-slate-300 hover:text-white flex-shrink-0"
                            >
                              <span className="material-symbols-outlined text-[13px] text-indigo-400">
                                bookmark
                              </span>
                              <span>Focus Page {activePage}</span>
                            </button>
                          )}
                          {voiceSupported && currentDoc && (
                            <button
                              type="button"
                              onClick={handleToggleVoiceInput}
                              className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 transition-colors cursor-pointer flex-shrink-0 ${
                                isListening
                                  ? "bg-red-500/20 border border-red-500/50 text-red-300 animate-pulse"
                                  : "bg-slate-800/70 hover:bg-slate-800 text-slate-300 hover:text-white"
                              }`}
                              title={isListening ? "Stop voice input" : "Ask with voice"}
                            >
                              <span className="material-symbols-outlined text-[13px]">
                                {isListening ? "mic_off" : "mic"}
                              </span>
                              <span>{isListening ? "Listening..." : "Voice"}</span>
                            </button>
                          )}
                          <span className="hidden sm:inline text-[10px] text-slate-500 truncate">
                            Enter to send • Shift+Enter for new line
                          </span>
                        </div>

                        {isAiThinking ? (
                          <button
                            type="button"
                            onClick={stopGenerating}
                            className="px-4 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-medium text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer flex-shrink-0"
                            title="Stop generating"
                          >
                            <span>Stop</span>
                            <span className="material-symbols-outlined text-[15px]">stop_circle</span>
                          </button>
                        ) : (
                          <button
                            type="submit"
                            disabled={!inputQuestion.trim() || !currentDoc}
                            className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:from-indigo-600 hover:to-purple-700 disabled:opacity-40 text-white font-medium text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer flex-shrink-0"
                          >
                            <span>Send</span>
                            <span className="material-symbols-outlined text-[15px]">send</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </form>
                </div>
              </section>
            )}
          </div>

          {/* 3. UPLOAD PDF MODAL */}
          {uploadModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
              <div className="max-w-lg w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-6">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-indigo-300">
                      <span className="material-symbols-outlined text-[20px]">upload_file</span>
                    </div>
                    <div>
                      <h3 className="font-headline-sm text-base font-bold text-slate-100">
                        Upload PDF Document
                      </h3>
                      <p className="text-xs text-slate-400">
                        Prepare your document for instant Q&amp;A and page references
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setUploadModalOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                {/* Hidden File Input */}
                <input
                  id="pdf-upload-input"
                  name="pdf-upload-input"
                  type="file"
                  ref={fileInputRef}
                  accept=".pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) handleRealUpload(file);
                  }}
                />

                {uploadError && (
                  <div className="mb-4 p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                    <span className="material-symbols-outlined text-red-400 text-[16px]">error</span>
                    <span>{uploadError}</span>
                  </div>
                )}

                {/* Drag & Drop Box */}
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleRealUpload(file);
                  }}
                  className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer mb-6 group ${
                    isUploading
                      ? "border-cyan-500 bg-cyan-950/20"
                      : "border-slate-700 hover:border-indigo-500 bg-slate-900/40 hover:bg-slate-900/80"
                  }`}
                >
                  {isUploading ? (
                    <div className="flex flex-col items-center justify-center space-y-3">
                      <div className="w-12 h-12 border-3 border-indigo-500 border-t-cyan-400 rounded-full animate-spin"></div>
                      <div className="text-sm font-semibold text-cyan-300">
                        Processing your PDF...
                      </div>
                      <p className="text-xs text-slate-400 font-label-code">
                        {uploadProgressText || "Reading pages and preparing smart search..."}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="w-14 h-14 rounded-2xl bg-indigo-950/60 border border-indigo-700/50 mx-auto flex items-center justify-center text-indigo-400 group-hover:scale-110 transition-transform mb-3">
                        <span className="material-symbols-outlined text-3xl">cloud_upload</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-200 mb-1">
                        Drag and drop your PDF here, or{" "}
                        <span className="text-indigo-400 underline underline-offset-2">browse files</span>
                      </div>
                      <p className="text-xs text-slate-500 font-label-code">
                        Supports standard PDF files up to 100 MB
                      </p>
                    </>
                  )}
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
                  <button
                    onClick={() => setUploadModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-md transition-all cursor-pointer"
                  >
                    Select File
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 4. SHARE MODAL */}
          {shareModalOpen && currentDoc && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
              <div className="max-w-md w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
                  <h3 className="font-headline-sm text-base font-bold text-slate-100 flex items-center gap-2">
                    <span className="material-symbols-outlined text-indigo-400 text-[18px]">
                      share
                    </span>
                    <span>Share Document Session</span>
                  </h3>
                  <button
                    onClick={() => setShareModalOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>

                <p className="text-xs text-slate-400 mb-4">
                  Share access to <span className="text-slate-200 font-medium">{currentDoc.name}</span>.
                </p>

                <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2 mb-6">
                  <input
                    type="text"
                    readOnly
                    value={
                      typeof window !== "undefined"
                        ? `${window.location.origin}/pdf-discuss?doc=${currentDoc.id}`
                        : `/pdf-discuss?doc=${currentDoc.id}`
                    }
                    className="bg-transparent text-xs text-slate-300 w-full focus:outline-none font-label-code"
                  />
                  <button
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        navigator.clipboard.writeText(
                          `${window.location.origin}/pdf-discuss?doc=${currentDoc.id}`
                        );
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors cursor-pointer flex-shrink-0"
                  >
                    {copiedLink ? "Copied!" : "Copy Link"}
                  </button>
                </div>

                <button
                  onClick={() => setShareModalOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* 5. EXPORT MODAL */}
          {exportModalOpen && currentDoc && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
              <div className="max-w-md w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
                  <h3 className="font-headline-sm text-base font-bold text-slate-100 flex items-center gap-2">
                    <span className="material-symbols-outlined text-cyan-400 text-[18px]">
                      download
                    </span>
                    <span>Export Briefing &amp; Citations</span>
                  </h3>
                  <button
                    onClick={() => setExportModalOpen(false)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>

                <p className="text-xs text-slate-400 mb-5">
                  Select export format for the current conversation and citations for{" "}
                  <span className="text-slate-200 font-medium">{currentDoc.name}</span>:
                </p>

                <div className="space-y-2.5 mb-6">
                  <button
                    onClick={handleExportMarkdown}
                    className="w-full p-3 rounded-xl bg-slate-900/80 hover:bg-indigo-950/40 border border-slate-800 hover:border-indigo-500/50 flex items-center justify-between text-xs transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-indigo-400 text-[18px]">
                        code
                      </span>
                      <span className="font-medium text-slate-200">
                        Executive Markdown Summary (.md)
                      </span>
                    </div>
                    <span className="text-[10px] font-label-code text-cyan-400 bg-slate-800 px-2 py-0.5 rounded">
                      Download
                    </span>
                  </button>

                  <button
                    onClick={handleExportJSON}
                    className="w-full p-3 rounded-xl bg-slate-900/80 hover:bg-indigo-950/40 border border-slate-800 hover:border-indigo-500/50 flex items-center justify-between text-xs transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-indigo-400 text-[18px]">
                        data_object
                      </span>
                      <span className="font-medium text-slate-200">
                        Full Chat &amp; Citations (.json)
                      </span>
                    </div>
                    <span className="text-[10px] font-label-code text-cyan-400 bg-slate-800 px-2 py-0.5 rounded">
                      Download
                    </span>
                  </button>
                </div>

                <button
                  onClick={() => setExportModalOpen(false)}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* 6. DELETE CONFIRMATION MODAL */}
          {deleteConfirmDoc && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
              <div className="max-w-md w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
                <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
                  <h3 className="font-headline-sm text-base font-bold text-slate-100 flex items-center gap-2">
                    <span className="material-symbols-outlined text-red-400 text-[20px]">
                      delete_forever
                    </span>
                    <span>Delete Uploaded PDF</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmDoc(null)}
                    disabled={Boolean(deletingDocId)}
                    className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed mb-6">
                  Are you sure you want to permanently delete{" "}
                  <span className="text-white font-semibold">{deleteConfirmDoc.name}</span>? This
                  will remove the file and its saved search data. This action cannot be undone.
                </p>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmDoc(null)}
                    disabled={Boolean(deletingDocId)}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteDocument}
                    disabled={Boolean(deletingDocId)}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {deletingDocId ? "hourglass_top" : "delete"}
                    </span>
                    <span>{deletingDocId ? "Deleting..." : "Delete PDF"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </Show>
    </>
  );
}
