"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Show, SignInButton, UserButton, useUser } from "@clerk/nextjs";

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
    textExcerpt: string;
  }[];
  thoughtProcess?: string;
}

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000";

export default function PDFDiscussPage() {
  const { user } = useUser();

  // Document Collection State (100% Dynamic, starts empty or loaded from backend)
  const [documents, setDocuments] = useState<DocumentData[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<number>(1);
  const [zoomLevel, setZoomLevel] = useState<number>(100);
  const [activeHighlight, setActiveHighlight] = useState<string | null>(null);
  const [activeCitationJump, setActiveCitationJump] = useState<string | null>(null);

  // Layout View Mode: 'split' | 'viewer-focus' | 'chat-focus'
  const [viewMode, setViewMode] = useState<"split" | "viewer-focus" | "chat-focus">("split");
  // Canvas View Mode: 'text' (parsed layer) | 'native' (embedded PDF file)
  const [canvasViewMode, setCanvasViewMode] = useState<"text" | "native">("text");

  // Sidebar States
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<"thumbnails" | "outline" | "metadata">("thumbnails");

  // In-Page Search
  const [docSearchQuery, setDocSearchQuery] = useState<string>("");

  // Model Selection
  const [selectedModel, setSelectedModel] = useState<string>("Gemini 3.8 Flash");
  const [modelDropdownOpen, setModelDropdownOpen] = useState<boolean>(false);

  // Audio Waveform Toggle
  const [audioModeActive, setAudioModeActive] = useState<boolean>(false);

  // Modals & Upload
  const [uploadModalOpen, setUploadModalOpen] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgressText, setUploadProgressText] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Chat Messages & Streaming
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [inputQuestion, setInputQuestion] = useState<string>("");
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Active Document
  const currentDoc = documents.find((d) => d.id === selectedDocId) || documents[0] || null;

  // 1. Fetch real documents from backend on load
  const refreshDocuments = async () => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/documents`);
      if (!res.ok) return;
      const data = await res.json();

      if (data && data.documents && data.documents.length > 0) {
        const mappedDocs: DocumentData[] = data.documents.map((d: any) => ({
          id: d.id,
          name: d.name,
          category: d.category || "Uploaded PDF",
          totalPages: d.totalPages || 1,
          fileSize: d.fileSize || "1.0 MB",
          uploadDate: "Uploaded File",
          status: "ready",
          ragChunks: d.ragChunks || 1,
          confidence: d.confidence || "99.8%",
          samplePrompts: d.samplePrompts || [
            "Summarize the key findings of this document",
            "What are the main numbers, figures, or dates?",
            "Extract critical obligations, conditions, or risk factors",
          ],
          pages: Object.fromEntries(
            Object.entries(d.pages || {}).map(([k, p]: any) => [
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
        }));

        setDocuments(mappedDocs);
        if (!selectedDocId || !mappedDocs.some((d) => d.id === selectedDocId)) {
          setSelectedDocId(mappedDocs[0].id);
          setActivePage(1);
        }
      } else {
        setDocuments([]);
        setSelectedDocId(null);
      }
    } catch {
      // Backend not reached, documents remain empty
    }
  };

  useEffect(() => {
    refreshDocuments();
  }, []);

  // Scroll to bottom of chat
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, isAiThinking]);

  // Handle citation click -> jump to real page
  const handleCitationClick = (page: number, tag: string) => {
    setActivePage(page);
    setActiveHighlight(tag);
    setActiveCitationJump(tag);
    setTimeout(() => setActiveCitationJump(null), 2500);
  };

  // Switch document
  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    setActivePage(1);
    setActiveHighlight(null);
    setChatMessages([]);
  };

  // Delete Document Handler
  const handleDeleteDocument = async (e: React.MouseEvent, docId: string) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this document and its vector embeddings?")) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/documents/${docId}`, { method: "DELETE" });
      if (res.ok) {
        setDocuments((prev) => {
          const updated = prev.filter((d) => d.id !== docId);
          if (selectedDocId === docId) {
            setSelectedDocId(updated.length > 0 ? updated[0].id : null);
            setActivePage(1);
            setChatMessages([]);
          }
          return updated;
        });
      }
    } catch {
      alert("Failed to delete document from backend.");
    }
  };

  // Real Upload Handler
  const handleRealUpload = async (file: File) => {
    if (!file || !file.name.toLowerCase().endsWith(".pdf")) {
      alert("Please select a valid .pdf file.");
      return;
    }

    setIsUploading(true);
    setUploadProgressText("Extracting pages, tables, and indexing into ChromaDB...");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`${BACKEND_URL}/api/documents/upload`, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        throw new Error(`Upload failed with status ${res.status}`);
      }

      const data = await res.json();
      if (data.status === "success" && data.document) {
        const d = data.document;
        const newDoc: DocumentData = {
          id: d.id,
          name: d.name,
          category: d.category || "Uploaded PDF",
          totalPages: d.totalPages || 1,
          fileSize: d.fileSize || "< 1 MB",
          uploadDate: "Just now",
          status: "ready",
          ragChunks: d.ragChunks || 1,
          confidence: "99.8%",
          samplePrompts: d.samplePrompts || [
            "Summarize the key findings of this document",
            "What are the main numbers, figures, or dates?",
            "Extract critical obligations, conditions, or risk factors",
          ],
          pages: Object.fromEntries(
            Object.entries(d.pages || {}).map(([k, p]: any) => [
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

        setDocuments((prev) => [newDoc, ...prev]);
        setSelectedDocId(newDoc.id);
        setActivePage(1);
        setChatMessages([]);
        setUploadModalOpen(false);
      }
    } catch (err: any) {
      alert(`Upload error: ${err.message}. Please verify the backend is running on ${BACKEND_URL}.`);
    } finally {
      setIsUploading(false);
      setUploadProgressText("");
    }
  };

  // Real Streaming Chat Handler
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputQuestion.trim() || isAiThinking || !currentDoc) return;

    const userText = inputQuestion.trim();
    setInputQuestion("");

    const userMsgId = `usr-${Date.now()}`;
    const newMsg: ChatMessage = {
      id: userMsgId,
      sender: "user",
      text: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    const aiMsgId = `ai-${Date.now()}`;
    const pendingAiMsg: ChatMessage = {
      id: aiMsgId,
      sender: "ai",
      text: "",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      thoughtProcess: `Searching ChromaDB vector index for "${currentDoc.name}"...`,
      citationPills: [],
    };

    const previousHistory = chatMessages.map((m) => ({
      sender: m.sender,
      text: m.text,
    }));

    setChatMessages((prev) => [...prev, newMsg, pendingAiMsg]);
    setIsAiThinking(true);

    try {
      const formData = new FormData();
      formData.append("doc_id", currentDoc.id);
      formData.append("message", userText);
      formData.append("history", JSON.stringify(previousHistory));

      const response = await fetch(`${BACKEND_URL}/api/chat/stream`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Server returned HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n\n");

        for (const line of lines) {
          const trimmed = line.trim();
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
                          thoughtProcess: `Retrieved ${data.citations.length} grounded chunks with strict zero-hallucination filter.`,
                        }
                      : m
                  )
                );
              } else if (data.type === "token") {
                accumulated += data.token;
                setChatMessages((prev) =>
                  prev.map((m) => (m.id === aiMsgId ? { ...m, text: accumulated } : m))
                );
              } else if (data.type === "error") {
                accumulated += `\n\n*(Error: ${data.error})*`;
                setChatMessages((prev) =>
                  prev.map((m) => (m.id === aiMsgId ? { ...m, text: accumulated } : m))
                );
              }
            } catch {
              // Partial JSON chunk
            }
          }
        }
      }
    } catch (err: any) {
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                text: `Could not reach the RAG backend service on ${BACKEND_URL}.\n\nPlease ensure your FastAPI server is running with \`uvicorn app.main:app --port 8000\`.`,
                thoughtProcess: "Connection error.",
              }
            : m
        )
      );
    } finally {
      setIsAiThinking(false);
    }
  };

  // Export handlers
  const handleExportMarkdown = () => {
    if (!currentDoc) return;
    const lines = [
      `# Discussion Report: ${currentDoc.name}`,
      `Generated on ${new Date().toLocaleString()}`,
      `Total Pages: ${currentDoc.totalPages} | Chunks: ${currentDoc.ragChunks}`,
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

  // Filtered search count
  const searchMatches =
    docSearchQuery.trim() && currentPageData.text
      ? (currentPageData.text.toLowerCase().match(new RegExp(docSearchQuery.toLowerCase(), "g")) || [])
          .length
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
              <div className="relative group">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer">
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
                  <span className="material-symbols-outlined text-slate-400 text-[16px] group-hover:translate-y-0.5 transition-transform">
                    expand_more
                  </span>
                </div>

                {/* Dropdown Menu */}
                <div className="absolute top-full left-0 mt-1 w-80 bg-slate-900/95 backdrop-blur-xl border border-slate-800 rounded-2xl shadow-2xl p-2 hidden group-hover:block z-50 animate-in fade-in-50">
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
                        onClick={() => handleSelectDoc(doc.id)}
                        className={`w-full text-left p-2.5 rounded-xl flex items-center gap-3 transition-colors cursor-pointer group/item ${
                          doc.id === selectedDocId
                            ? "bg-indigo-600/20 text-indigo-200 border border-indigo-500/30"
                            : "hover:bg-slate-800/80 text-slate-300"
                        }`}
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
                        <button
                          onClick={(e) => handleDeleteDocument(e, doc.id)}
                          className="opacity-0 group-hover/item:opacity-100 p-1 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all"
                          title="Delete document"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      </div>
                    ))
                  )}
                  <div className="mt-2 pt-2 border-t border-slate-800">
                    <button
                      onClick={() => setUploadModalOpen(true)}
                      className="w-full py-2 px-3 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <span className="material-symbols-outlined text-[16px]">upload_file</span>
                      <span>Upload New PDF</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* RAG Status */}
              <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-950/40 border border-emerald-800/40 text-[11px] font-label-code text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>RAG Active</span>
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
                <span>Split View</span>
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
                <span>Document Focus</span>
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
                <span>Discuss Focus</span>
              </button>
            </div>

            {/* Right Action Icons & User Profile */}
            <div className="flex items-center gap-2.5">
              {/* Model Picker Pill */}
              <div className="relative hidden xl:block">
                <button
                  onClick={() => setModelDropdownOpen(!modelDropdownOpen)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-cyan-400 text-[16px]">
                    auto_awesome
                  </span>
                  <span>{selectedModel}</span>
                  <span className="material-symbols-outlined text-slate-400 text-[14px]">
                    arrow_drop_down
                  </span>
                </button>

                {modelDropdownOpen && (
                  <div className="absolute right-0 mt-1 w-52 bg-slate-900 border border-slate-800 rounded-xl shadow-xl p-1.5 z-50">
                    {["Gemini 3.8 Flash", "Gemini 3.5 Flash", "Gemini Flash Latest"].map((model) => (
                      <button
                        key={model}
                        onClick={() => {
                          setSelectedModel(model);
                          setModelDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between cursor-pointer ${
                          selectedModel === model
                            ? "bg-indigo-600/20 text-indigo-300"
                            : "text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        <span>{model}</span>
                        {selectedModel === model && (
                          <span className="material-symbols-outlined text-[14px] text-cyan-400">
                            check
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Upload PDF Button */}
              <button
                onClick={() => setUploadModalOpen(true)}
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
                                    if (currentDoc.pages[pageNum]?.highlightTag) {
                                      setActiveHighlight(currentDoc.pages[pageNum].highlightTag!);
                                    }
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
                                    if (pageData.highlightTag) {
                                      setActiveHighlight(pageData.highlightTag);
                                    }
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
                                <span>Vector Chunks</span>
                                <span className="font-label-code text-cyan-400">
                                  {currentDoc.ragChunks}
                                </span>
                              </div>
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>Vector Store</span>
                                <span className="font-label-code text-purple-300">
                                  ChromaDB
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
                            type="number"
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

                      {/* Search In Page */}
                      <div className="hidden lg:flex items-center gap-2 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-300">
                        <span className="material-symbols-outlined text-slate-400 text-[16px]">
                          search
                        </span>
                        <input
                          type="text"
                          placeholder="Find in page text..."
                          value={docSearchQuery}
                          onChange={(e) => setDocSearchQuery(e.target.value)}
                          className="bg-transparent border-none text-xs text-slate-200 focus:outline-none w-32 xl:w-44 placeholder:text-slate-500"
                        />
                        {searchMatches > 0 && (
                          <span className="text-[10px] font-label-code text-cyan-400">
                            {searchMatches} matches
                          </span>
                        )}
                      </div>

                      {/* View Layer Switcher & Zoom */}
                      <div className="flex items-center gap-2">
                        {/* Toggle between Parsed Text and Native Embedded PDF */}
                        <div className="flex items-center bg-slate-900 rounded-lg border border-slate-800 p-0.5">
                          <button
                            onClick={() => setCanvasViewMode("text")}
                            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                              canvasViewMode === "text"
                                ? "bg-indigo-600 text-white"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                            title="View Extracted Text Layer"
                          >
                            Extracted Text
                          </button>
                          <button
                            onClick={() => setCanvasViewMode("native")}
                            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                              canvasViewMode === "native"
                                ? "bg-indigo-600 text-white"
                                : "text-slate-400 hover:text-slate-200"
                            }`}
                            title="View Native PDF Document"
                          >
                            Native PDF
                          </button>
                        </div>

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
                        <iframe
                          src={`${BACKEND_URL}/api/documents/${currentDoc.id}/file#page=${activePage}`}
                          className="w-full h-full rounded-xl border border-slate-800 shadow-2xl"
                          title="Native PDF Viewer"
                        />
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

                          {/* Extracted Structured Table (if detected) */}
                          {currentPageData.tableData &&
                            currentPageData.tableData.headers &&
                            currentPageData.tableData.headers.length > 0 && (
                              <div className="mb-6 p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 overflow-x-auto shadow-inner">
                                <div className="flex items-center gap-2 mb-3 text-xs font-semibold text-cyan-400">
                                  <span className="material-symbols-outlined text-[16px]">table_chart</span>
                                  <span>Structured Table Detected on Page {activePage}</span>
                                </div>
                                <table className="w-full text-left text-xs border-collapse">
                                  <thead>
                                    <tr className="border-b border-slate-700/80 bg-slate-800/50">
                                      {currentPageData.tableData.headers.map((h, i) => (
                                        <th key={i} className="py-2.5 px-3 font-semibold text-slate-200">
                                          {h}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-800/60">
                                    {currentPageData.tableData.rows.map((row, rIdx) => (
                                      <tr key={rIdx} className="hover:bg-slate-800/30 transition-colors">
                                        {row.map((cell, cIdx) => (
                                          <td key={cIdx} className="py-2.5 px-3 text-slate-300 font-label-code text-[11px]">
                                            {cell}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}

                          {/* Real Extracted Paragraphs */}
                          <div className="space-y-4 text-sm leading-relaxed text-slate-300 font-body">
                            {currentPageData.paragraphs && currentPageData.paragraphs.length > 0 ? (
                              currentPageData.paragraphs.map((paragraph, idx) => (
                                <div
                                  key={idx}
                                  className="p-3 rounded-xl hover:bg-slate-900/40 transition-all text-slate-300"
                                >
                                  <p className="whitespace-pre-wrap">{paragraph}</p>
                                </div>
                              ))
                            ) : (
                              <div className="p-8 text-center text-slate-500 text-xs font-label-code">
                                No text detected on Page {activePage}.
                              </div>
                            )}
                          </div>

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
                        Upload any PDF to parse its layout, extract semantic chunks, and discuss it in real time with Gemini RAG.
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
                <div className="h-12 bg-[#0c101a] border-b border-slate-800 px-4 flex items-center justify-between flex-shrink-0">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse"></div>
                    <span className="font-headline-sm text-xs font-bold text-slate-100 truncate max-w-[200px]">
                      {currentDoc ? currentDoc.name : "PDF Intelligence"}
                    </span>
                    <span className="text-[10px] font-label-code px-2 py-0.5 rounded-full bg-indigo-950/60 border border-indigo-700/40 text-indigo-300">
                      RAG Live
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {/* Audio Toggle */}
                    <button
                      onClick={() => setAudioModeActive(!audioModeActive)}
                      className={`p-1.5 rounded-lg text-xs flex items-center gap-1 transition-colors cursor-pointer ${
                        audioModeActive
                          ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                          : "text-slate-400 hover:text-white hover:bg-slate-800"
                      }`}
                      title="Audio Waveform Mode"
                    >
                      <span className="material-symbols-outlined text-[16px]">graphic_eq</span>
                    </button>

                    {/* Clear Conversation */}
                    <button
                      onClick={() => setChatMessages([])}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                      title="Clear Messages"
                    >
                      <span className="material-symbols-outlined text-[16px]">restart_alt</span>
                    </button>
                  </div>
                </div>

                {/* Audio Waves Banner */}
                {audioModeActive && (
                  <div className="bg-gradient-to-r from-indigo-950/70 via-cyan-950/60 to-purple-950/70 border-b border-cyan-800/40 px-4 py-2 flex items-center justify-between text-xs">
                    <span className="text-cyan-300 font-label-code text-[11px] flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[14px] animate-pulse">mic</span>
                      Voice Synthesis Active
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="w-1 h-3 bg-cyan-400 rounded-full animate-bounce"></span>
                      <span className="w-1 h-5 bg-indigo-400 rounded-full animate-bounce [animation-delay:0.1s]"></span>
                      <span className="w-1 h-4 bg-purple-400 rounded-full animate-bounce [animation-delay:0.2s]"></span>
                    </div>
                  </div>
                )}

                {/* Suggested Prompts */}
                {currentDoc && currentDoc.samplePrompts && (
                  <div className="px-4 py-2.5 bg-[#090d16]/80 border-b border-slate-800/60 overflow-x-auto flex items-center gap-2 no-scrollbar">
                    <span className="text-[10px] font-label-code text-slate-500 uppercase tracking-wider flex-shrink-0">
                      Suggested:
                    </span>
                    {currentDoc.samplePrompts.map((prompt, pIdx) => (
                      <button
                        key={pIdx}
                        onClick={() => setInputQuestion(prompt)}
                        className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/50 text-[11px] text-slate-300 hover:text-white whitespace-nowrap transition-colors flex-shrink-0 cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                {/* Conversation Feed */}
                <div className="flex-1 overflow-y-auto p-4 space-y-5">
                  {chatMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400">
                      <div className="w-14 h-14 rounded-2xl bg-indigo-950/60 border border-indigo-700/40 flex items-center justify-center text-indigo-400 mb-3 shadow-lg">
                        <span className="material-symbols-outlined text-3xl">neurology</span>
                      </div>
                      <div className="font-headline-sm text-sm font-semibold text-slate-200 mb-1">
                        {currentDoc ? `Discuss ${currentDoc.name}` : "No Document Selected"}
                      </div>
                      <p className="text-xs text-slate-400 max-w-xs mb-4">
                        {currentDoc
                          ? "Ask any question below or click a suggested prompt to search with zero hallucinations."
                          : "Upload a PDF to start analyzing and asking questions."}
                      </p>
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.sender === "user" ? "items-end" : "items-start"
                        } space-y-1.5`}
                      >
                        <div className="flex items-center gap-2 text-[11px] font-label-code text-slate-400 px-1">
                          <span className="font-semibold text-slate-300">
                            {msg.sender === "user"
                              ? user?.firstName || "You"
                              : "PDF Intelligence Assistant"}
                          </span>
                          <span>•</span>
                          <span>{msg.timestamp}</span>
                        </div>

                        <div
                          className={`max-w-[92%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed ${
                            msg.sender === "user"
                              ? "bg-gradient-to-r from-indigo-600 to-indigo-700 text-white rounded-tr-sm shadow-md"
                              : "glass-panel-elevated border border-slate-800 text-slate-200 rounded-tl-sm shadow-xl"
                          }`}
                        >
                          {msg.thoughtProcess && (
                            <div className="mb-3 p-2 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400 font-label-code flex items-start gap-1.5">
                              <span className="material-symbols-outlined text-indigo-400 text-[14px] mt-0.5">
                                psychology
                              </span>
                              <span>{msg.thoughtProcess}</span>
                            </div>
                          )}

                          <div className="whitespace-pre-line space-y-2">{msg.text}</div>

                          {/* Dynamic Citations */}
                          {msg.citationPills && msg.citationPills.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap gap-2 items-center">
                              <span className="text-[10px] font-label-code text-slate-500 uppercase tracking-wider">
                                Citations:
                              </span>
                              {msg.citationPills.map((cit, cIdx) => (
                                <button
                                  key={cIdx}
                                  onClick={() => handleCitationClick(cit.page, cit.tag)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-700/60 hover:border-indigo-400 text-indigo-300 hover:text-white text-[11px] font-label-code transition-all cursor-pointer shadow-sm group"
                                  title={`Jump to Page ${cit.page}`}
                                >
                                  <span className="material-symbols-outlined text-[13px] text-cyan-400 group-hover:scale-110 transition-transform">
                                    find_in_page
                                  </span>
                                  <span>{cit.tag}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}

                  {isAiThinking && (
                    <div className="flex flex-col items-start space-y-1.5 animate-in fade-in">
                      <div className="flex items-center gap-2 text-[11px] font-label-code text-slate-400 px-1">
                        <span className="font-semibold text-slate-300">PDF Intelligence</span>
                        <span>•</span>
                        <span>Retrieving chunks...</span>
                      </div>
                      <div className="glass-panel rounded-2xl p-4 text-xs text-slate-300 flex items-center gap-3">
                        <div className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin"></div>
                        <span className="font-label-code text-cyan-400">
                          Retrieving grounded chunks from ChromaDB vector index...
                        </span>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Input Bar */}
                <div className="p-4 bg-[#0c101a] border-t border-slate-800">
                  <form onSubmit={handleSendMessage} className="relative flex flex-col space-y-2">
                    <div className="relative rounded-2xl bg-slate-900/90 border border-slate-800 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500 transition-all p-2.5">
                      <textarea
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
                            ? `Ask anything about ${currentDoc.name}...`
                            : "Upload a PDF above to ask questions..."
                        }
                        className="w-full bg-transparent text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none disabled:opacity-50"
                      />

                      <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                        {currentDoc ? (
                          <button
                            type="button"
                            onClick={() => setInputQuestion((q) => q + ` @Page ${activePage} `)}
                            className="px-2 py-1 rounded-md hover:bg-slate-800 text-[11px] font-label-code flex items-center gap-1 transition-colors cursor-pointer text-slate-400"
                          >
                            <span className="material-symbols-outlined text-[13px] text-indigo-400">
                              alternate_email
                            </span>
                            <span>Cite Page {activePage}</span>
                          </button>
                        ) : (
                          <div></div>
                        )}

                        <button
                          type="submit"
                          disabled={!inputQuestion.trim() || isAiThinking || !currentDoc}
                          className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500 via-purple-600 to-indigo-600 hover:from-indigo-600 hover:to-purple-700 disabled:opacity-40 text-white font-medium text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
                        >
                          <span>Send</span>
                          <span className="material-symbols-outlined text-[15px]">send</span>
                        </button>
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
                        Upload Document to RAG Index
                      </h3>
                      <p className="text-xs text-slate-400">
                        Extract vectors, tables, and structured citations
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
                  type="file"
                  ref={fileInputRef}
                  accept=".pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleRealUpload(file);
                  }}
                />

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
                        Processing PDF with PyMuPDF &amp; ChromaDB...
                      </div>
                      <p className="text-xs text-slate-400 font-label-code">
                        {uploadProgressText || "Generating semantic chunks and vector space..."}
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
                        JSON Vector Citations &amp; History (.json)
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
        </div>
      </Show>
    </>
  );
}
