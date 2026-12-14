"use client";

import React, { useEffect, useRef, useState } from "react";
import FormattedMessage from "./FormattedMessage";

export interface CitationPill {
  tag: string;
  page: number;
  docId?: string;
  docName?: string;
  textExcerpt: string;
}

export interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
  citationPills?: CitationPill[];
  thoughtProcess?: string;
}

export interface ChatDocSummary {
  id: string;
  name: string;
  category: string;
  totalPages: number;
  status?: "ready" | "indexing";
  executiveSummary?: string;
  samplePrompts: string[];
}

export interface ChatWindowProps {
  viewMode: "split" | "viewer-focus" | "chat-focus";
  chatWidth: number;
  isResizingChat: boolean;
  chatSectionRef: React.RefObject<HTMLElement | null>;
  onStartResize: (e: React.MouseEvent) => void;

  documents: ChatDocSummary[];
  currentDoc: ChatDocSummary | null;
  activeChatDocIds: string[];
  isMultiDocChat: boolean;
  onChangeCompareDocIds: React.Dispatch<React.SetStateAction<string[]>>;

  backendOnline: boolean | null;
  isAiThinking: boolean;
  isProcessingDoc?: boolean;
  processingPercent?: number;
  processingText?: string;
  isChatLocked?: boolean;
  onOpenUpgrade?: () => void;
  chatMessages: ChatMessage[];
  inputQuestion: string;
  onInputChange: (val: string) => void;
  onSubmitQuestion: (questionText: string) => void;
  onSendMessage: (e?: React.FormEvent) => void;
  onStopGenerating: () => void;
  onClearChat: () => void;

  activePage: number;
  onCitationClick: (page: number, tag: string, docId?: string) => void;
  onSendFeedback: (messageId: string, rating: "up" | "down") => void;

  voiceSupported: boolean;
  isListening: boolean;
  onToggleVoiceInput: () => void;
  speakingMsgId: string | null;
  loadingVoiceMsgId: string | null;
  onSpeakAnswer: (msgId: string, text: string) => void;

  userFirstName?: string | null;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
  chatInputRef: React.RefObject<HTMLTextAreaElement | null>;
}

export default function ChatWindow({
  viewMode,
  chatWidth,
  isResizingChat,
  chatSectionRef,
  onStartResize,
  documents,
  currentDoc,
  activeChatDocIds,
  isMultiDocChat,
  onChangeCompareDocIds,
  backendOnline,
  isAiThinking,
  isProcessingDoc = false,
  processingPercent = 0,
  processingText = "",
  isChatLocked = false,
  onOpenUpgrade,
  chatMessages,
  inputQuestion,
  onInputChange,
  onSubmitQuestion,
  onSendMessage,
  onStopGenerating,
  onClearChat,
  activePage,
  onCitationClick,
  onSendFeedback,
  voiceSupported,
  isListening,
  onToggleVoiceInput,
  speakingMsgId,
  loadingVoiceMsgId,
  onSpeakAnswer,
  userFirstName,
  messagesEndRef,
  chatInputRef,
}: ChatWindowProps) {
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [feedbackByMsgId, setFeedbackByMsgId] = useState<Record<string, "up" | "down">>({});
  const [showScrollDown, setShowScrollDown] = useState<boolean>(false);
  const [expandedSourcesMsgId, setExpandedSourcesMsgId] = useState<string | null>(null);
  const [compareMenuOpen, setCompareMenuOpen] = useState<boolean>(false);

  const compareMenuRef = useRef<HTMLDivElement>(null);
  const chatFeedRef = useRef<HTMLDivElement>(null);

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

  const handleNewChat = () => {
    setExpandedSourcesMsgId(null);
    setFeedbackByMsgId({});
    onClearChat();
  };

  return (
    <section
      ref={chatSectionRef}
      style={viewMode === "chat-focus" ? undefined : { ["--chat-w" as string]: `${chatWidth}px` }}
      className={`flex flex-col bg-[#0b0f19] z-10 min-w-0 relative ${
        isResizingChat ? "" : "transition-[width] duration-200"
      } ${viewMode === "chat-focus" ? "flex-1" : "w-full md:w-[var(--chat-w)] max-w-full"}`}
    >
      {/* Resize handle (desktop) */}
      {viewMode !== "chat-focus" && (
        <div
          onMouseDown={onStartResize}
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize chat panel"
          aria-valuemin={380}
          aria-valuenow={chatWidth}
          className={`hidden md:block absolute left-0 top-0 bottom-0 w-2 -translate-x-1/2 cursor-col-resize z-30 hover:bg-indigo-500/40 active:bg-indigo-500/60 transition-colors ${
            isResizingChat ? "bg-indigo-500/60" : ""
          }`}
        />
      )}

      {/* Header */}
      <div className="h-14 bg-[#0c101a]/95 backdrop-blur-md border-b border-slate-800/90 px-4 flex items-center justify-between flex-shrink-0 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full flex-shrink-0 ${
              backendOnline === false
                ? "bg-red-400"
                : isAiThinking
                ? "bg-amber-400 animate-ping"
                : "bg-emerald-400"
            }`}
          />
          <span className="font-headline-sm text-xs font-semibold text-slate-100 truncate max-w-[200px]">
            {isMultiDocChat
              ? `Comparing ${activeChatDocIds.length} PDFs`
              : currentDoc
              ? currentDoc.name
              : "Document Assistant"}
          </span>
          <span className="hidden sm:inline-flex text-[10px] font-label-code px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-400 flex-shrink-0">
            {backendOnline === false ? "Offline" : isAiThinking ? "Thinking…" : "Ready"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {documents.length > 1 && (
            <div className="relative" ref={compareMenuRef}>
              <button
                type="button"
                onClick={() => setCompareMenuOpen((open) => !open)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  isMultiDocChat
                    ? "bg-indigo-600/25 border-indigo-500/50 text-indigo-200"
                    : "bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300 hover:text-white"
                }`}
                title="Select multiple PDFs to ask across documents"
              >
                <span className="material-symbols-outlined text-[14px]">library_books</span>
                <span>{isMultiDocChat ? `${activeChatDocIds.length} PDFs` : "Compare"}</span>
              </button>

              {compareMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-72 bg-slate-900/95 backdrop-blur-xl border border-slate-800 rounded-2xl shadow-2xl p-2 z-50 space-y-1">
                  <div className="px-2 py-1 flex items-center justify-between border-b border-slate-800 mb-1">
                    <span className="text-[10px] font-label-code uppercase tracking-wider text-slate-400">
                      Chat Scope
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeCompareDocIds(documents.map((d) => d.id))}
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
                          onChangeCompareDocIds((prev) => {
                            const base =
                              prev.length > 0 ? prev : currentDoc ? [currentDoc.id] : [];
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
            <span className="hidden md:inline-flex items-center px-2 py-1 rounded-lg bg-slate-900/70 border border-slate-800/80 text-[10px] font-label-code text-slate-400">
              {Math.ceil(chatMessages.length / 2)}Q
            </span>
          )}
          <button
            type="button"
            onClick={handleNewChat}
            disabled={chatMessages.length === 0 || isAiThinking}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white bg-slate-900/80 hover:bg-slate-800 border border-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
            title="Start a new conversation"
          >
            <span className="material-symbols-outlined text-[14px]">restart_alt</span>
            <span>New Chat</span>
          </button>
        </div>
      </div>

      {/* Multi-PDF Active Scope Strip */}
      {isMultiDocChat && (
        <div className="px-4 py-1.5 bg-indigo-950/35 border-b border-indigo-500/20 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-indigo-200 min-w-0 truncate">
            <span className="material-symbols-outlined text-[14px] text-indigo-400 flex-shrink-0">
              compare_arrows
            </span>
            <span className="truncate">
              Searching across{" "}
              {activeChatDocIds
                .map((id) => documents.find((d) => d.id === id)?.name)
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onChangeCompareDocIds(currentDoc ? [currentDoc.id] : [])}
            className="text-[10px] font-label-code text-slate-400 hover:text-white flex-shrink-0 cursor-pointer"
          >
            Reset
          </button>
        </div>
      )}

      {/* Conversation Feed */}
      <div
        ref={chatFeedRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
          setShowScrollDown(distFromBottom > 180);
        }}
        className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 space-y-5 relative"
        aria-live="polite"
        aria-relevant="additions text"
        role="log"
        aria-label="Conversation"
      >
        {isProcessingDoc ? (
          <div className="h-full flex flex-col items-center justify-center p-4 sm:p-6 text-slate-300">
            <div className="w-full max-w-md rounded-2xl bg-slate-900/80 border border-cyan-500/30 p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
                  <span className="font-headline-sm text-sm font-semibold text-white">
                    Processing PDF...
                  </span>
                </div>
                <span className="font-label-code text-sm font-bold text-cyan-300 tabular-nums">
                  {processingPercent}%
                </span>
              </div>

              <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700/80">
                <div
                  className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-400 transition-all duration-300 ease-out rounded-full"
                  style={{ width: `${processingPercent}%` }}
                />
              </div>

              <p className="text-xs text-slate-300 font-label-code">
                {processingText || "Reading, extracting content, chunking, and indexing..."}
              </p>

              <div className="pt-2 border-t border-slate-800/80 flex items-center gap-2 text-[11px] text-slate-400">
                <span className="material-symbols-outlined text-[15px] text-indigo-400">lock_clock</span>
                <span>
                  You can preview the PDF on the left. Chat will unlock automatically when indexing completes.
                </span>
              </div>
            </div>
          </div>
        ) : chatMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-2 sm:p-6 text-slate-400">
            <div className="w-full max-w-lg space-y-5">
              <div className="text-center">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-cyan-500/20 border border-indigo-500/30 mx-auto flex items-center justify-center text-indigo-300 mb-3 shadow-lg">
                  <span className="material-symbols-outlined text-2xl">neurology</span>
                </div>
                {currentDoc && (
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-[10px] font-label-code text-cyan-300 mb-2">
                    {currentDoc.category} · {currentDoc.totalPages}p
                  </span>
                )}
                <h2 className="font-headline-sm text-base sm:text-lg font-semibold text-slate-100 mb-1">
                  {currentDoc ? `Ask about ${currentDoc.name}` : "No Document Selected"}
                </h2>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {currentDoc
                    ? "Pick a starter question or ask anything below. Every answer includes clickable page citations."
                    : "Upload a PDF to start reading and asking questions."}
                </p>
              </div>

              {currentDoc &&
                currentDoc.executiveSummary &&
                !currentDoc.executiveSummary.startsWith("This document contains") && (
                  <div className="rounded-2xl p-4 bg-slate-900/60 border border-slate-800/90 text-left space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-300">
                      <span className="material-symbols-outlined text-[15px]">summarize</span>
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
                  <div className="grid grid-cols-1 gap-2">
                    {currentDoc.samplePrompts.map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={isProcessingDoc || isChatLocked}
                        onClick={() => onSubmitQuestion(prompt)}
                        className="w-full text-left px-3.5 py-2.5 rounded-xl bg-slate-900/75 hover:bg-indigo-950/50 border border-slate-800/90 hover:border-indigo-500/50 disabled:opacity-45 disabled:cursor-not-allowed text-xs text-slate-200 flex items-center justify-between gap-3 transition-all cursor-pointer group"
                      >
                        <span className="line-clamp-2 leading-snug">{prompt}</span>
                        <span className="material-symbols-outlined text-[16px] text-indigo-400 group-hover:translate-x-0.5 transition-transform flex-shrink-0">
                          arrow_forward
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          chatMessages.map((msg, msgIdx) => {
            const isUser = msg.sender === "user";
            const sourcesOpen = expandedSourcesMsgId === msg.id;
            const feedback = feedbackByMsgId[msg.id];
            const prevUserPrompt = !isUser
              ? [...chatMessages.slice(0, msgIdx)].reverse().find((m) => m.sender === "user")?.text
              : undefined;

            if (isUser) {
              return (
                <div key={msg.id} className="flex flex-col items-end space-y-1 group">
                  <div className="max-w-[84%] rounded-2xl rounded-tr-sm px-4 py-3 bg-gradient-to-br from-indigo-600 to-indigo-700 text-white text-sm leading-relaxed shadow-md">
                    <div className="whitespace-pre-line">{msg.text}</div>
                  </div>
                  <span className="text-[10px] font-label-code text-slate-500 px-1 opacity-75 group-hover:opacity-100 transition-opacity">
                    {userFirstName || "You"} · {msg.timestamp}
                  </span>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex flex-col items-start space-y-1.5">
                <div className="w-full rounded-2xl rounded-tl-sm p-4 sm:p-5 bg-[#101626]/90 border border-slate-800/85 text-slate-200 text-sm shadow-lg">
                  {/* Subtle AI Header */}
                  <div className="flex items-center justify-between mb-2.5 pb-2 border-b border-slate-800/60">
                    <div className="flex items-center gap-2 text-[11px] font-label-code text-slate-400">
                      <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-indigo-500 to-cyan-400 text-white flex items-center justify-center">
                        <span className="material-symbols-outlined text-[13px]">
                          auto_awesome
                        </span>
                      </span>
                      <span className="text-slate-200 font-medium">Assistant</span>
                      <span className="text-slate-600">·</span>
                      <span>{msg.timestamp}</span>
                    </div>
                  </div>

                  {/* Answer Content */}
                  {msg.text ? (
                    <FormattedMessage
                      text={msg.text}
                      onPageClick={(page) => onCitationClick(page, `Page ${page}`)}
                    />
                  ) : isAiThinking ? (
                    <div className="space-y-2.5 py-1" aria-label="Generating answer">
                      <div className="flex items-center gap-2.5 text-xs text-slate-300">
                        <div className="w-3.5 h-3.5 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
                        <span>Reading your document…</span>
                      </div>
                      <div className="space-y-1.5">
                        <div className="h-2.5 rounded-full bg-slate-800 animate-pulse w-11/12" />
                        <div className="h-2.5 rounded-full bg-slate-800 animate-pulse w-10/12" />
                        <div className="h-2.5 rounded-full bg-slate-800 animate-pulse w-7/12" />
                      </div>
                    </div>
                  ) : null}

                  {/* Friendly Sources Footer */}
                  {msg.citationPills && msg.citationPills.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-slate-800/70 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          <span className="text-[10px] font-label-code text-slate-400 uppercase tracking-wider mr-0.5">
                            Sources:
                          </span>
                          {msg.citationPills.map((cit, cIdx) => (
                            <button
                              key={cIdx}
                              type="button"
                              onClick={() => onCitationClick(cit.page, cit.tag, cit.docId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-950/70 hover:bg-indigo-900 border border-indigo-700/50 hover:border-indigo-400 text-indigo-200 hover:text-white text-[11px] font-label-code transition-all cursor-pointer group"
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
                          onClick={() => setExpandedSourcesMsgId(sourcesOpen ? null : msg.id)}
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
                              onClick={() => onCitationClick(cit.page, cit.tag, cit.docId)}
                              className="w-full text-left p-2.5 rounded-xl bg-slate-950/75 hover:bg-slate-900 border border-slate-800/80 transition-colors cursor-pointer"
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

                  {/* Clean Bottom Action Bar */}
                  {msg.text && (
                    <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSpeakAnswer(msg.id, msg.text)}
                          disabled={loadingVoiceMsgId === msg.id}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-label-code transition-colors cursor-pointer disabled:opacity-60 ${
                            speakingMsgId === msg.id
                              ? "bg-cyan-500/15 border border-cyan-500/40 text-cyan-300"
                              : "text-slate-400 hover:text-white hover:bg-slate-800/80"
                          }`}
                          title={
                            loadingVoiceMsgId === msg.id
                              ? "Preparing natural voice..."
                              : speakingMsgId === msg.id
                              ? "Stop reading"
                              : "Listen with natural voice"
                          }
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            {loadingVoiceMsgId === msg.id
                              ? "hourglass_top"
                              : speakingMsgId === msg.id
                              ? "stop_circle"
                              : "volume_up"}
                          </span>
                          <span>
                            {loadingVoiceMsgId === msg.id
                              ? "Loading…"
                              : speakingMsgId === msg.id
                              ? "Stop"
                              : "Listen"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(msg.text);
                            setCopiedMsgId(msg.id);
                            setTimeout(() => setCopiedMsgId(null), 2000);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-label-code transition-colors cursor-pointer ${
                            copiedMsgId === msg.id
                              ? "text-emerald-300 bg-emerald-500/10"
                              : "text-slate-400 hover:text-white hover:bg-slate-800/80"
                          }`}
                          title="Copy answer"
                        >
                          <span className="material-symbols-outlined text-[14px]">
                            {copiedMsgId === msg.id ? "check" : "content_copy"}
                          </span>
                          <span>{copiedMsgId === msg.id ? "Copied" : "Copy"}</span>
                        </button>

                        {prevUserPrompt && (
                          <button
                            type="button"
                            onClick={() => onSubmitQuestion(prevUserPrompt)}
                            disabled={isAiThinking}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-label-code text-slate-400 hover:text-white hover:bg-slate-800/80 disabled:opacity-40 transition-colors cursor-pointer"
                            title="Regenerate answer"
                          >
                            <span className="material-symbols-outlined text-[14px]">refresh</span>
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Helpful answer"
                          onClick={() => {
                            setFeedbackByMsgId((prev) => ({ ...prev, [msg.id]: "up" }));
                            onSendFeedback(msg.id, "up");
                          }}
                          className={`inline-flex items-center p-1.5 rounded-lg transition-colors cursor-pointer ${
                            feedback === "up"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "text-slate-400 hover:text-emerald-300 hover:bg-slate-800/80"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px]">thumb_up</span>
                        </button>
                        <button
                          type="button"
                          title="Needs improvement"
                          onClick={() => {
                            setFeedbackByMsgId((prev) => ({ ...prev, [msg.id]: "down" }));
                            onSendFeedback(msg.id, "down");
                          }}
                          className={`inline-flex items-center p-1.5 rounded-lg transition-colors cursor-pointer ${
                            feedback === "down"
                              ? "bg-red-500/15 text-red-300"
                              : "text-slate-400 hover:text-red-300 hover:bg-slate-800/80"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px]">thumb_down</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Floating Scroll-to-Latest Pill */}
      {showScrollDown && chatMessages.length > 0 && (
        <div className="flex justify-center -mt-10 mb-2 z-20 pointer-events-none">
          <button
            type="button"
            onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
            className="pointer-events-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-900/95 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-200 shadow-xl backdrop-blur-md transition-all cursor-pointer"
          >
            <span className="material-symbols-outlined text-[14px] text-cyan-400">
              arrow_downward
            </span>
            <span>Jump to latest</span>
          </button>
        </div>
      )}

      {/* Quick Ask Follow-up Chips (above composer) */}
      {currentDoc && currentDoc.samplePrompts && chatMessages.length > 0 && !isProcessingDoc && !isChatLocked && (
        <div className="px-4 pt-2 pb-1 bg-[#0c101a] border-t border-slate-800/70 overflow-x-auto flex items-center gap-1.5 no-scrollbar">
          <span className="text-[10px] font-label-code text-slate-500 uppercase tracking-wider flex-shrink-0 mr-1">
            Quick ask:
          </span>
          {currentDoc.samplePrompts.map((prompt, pIdx) => (
            <button
              key={pIdx}
              type="button"
              onClick={() => {
                onInputChange(prompt);
                chatInputRef.current?.focus();
              }}
              className="px-2.5 py-1 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-indigo-500/50 text-[11px] text-slate-300 hover:text-white whitespace-nowrap transition-colors flex-shrink-0 cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Free-Tier Chat Lock Banner */}
      {isChatLocked && !isProcessingDoc && (
        <div className="px-4 py-2.5 bg-amber-950/40 border-t border-amber-500/30 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-200 min-w-0">
            <span className="material-symbols-outlined text-[16px] text-amber-400 flex-shrink-0">
              lock
            </span>
            <span className="leading-snug">
              Free-tier question limit reached. You can still view your PDFs and previous conversations.
            </span>
          </div>
          {onOpenUpgrade && (
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-[11px] font-semibold transition-colors cursor-pointer"
            >
              Upgrade Plan
            </button>
          )}
        </div>
      )}

      {/* Input Bar */}
      <div className="p-3.5 sm:p-4 bg-[#0c101a] border-t border-slate-800/80">
        <form onSubmit={onSendMessage} className="relative flex flex-col">
          <div className="relative rounded-2xl bg-slate-900/90 border border-slate-800 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500/70 transition-all p-3">
            <textarea
              ref={chatInputRef}
              id="chat-question-input"
              name="chat-question-input"
              aria-label="Ask a question about your PDF"
              value={inputQuestion}
              onChange={(e) => {
                onInputChange(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  onSendMessage();
                }
              }}
              disabled={!currentDoc || isProcessingDoc || isChatLocked}
              rows={1}
              placeholder={
                isProcessingDoc
                  ? `Processing PDF (${processingPercent}%) — chat will unlock when ready...`
                  : isChatLocked
                  ? "Free-tier question limit reached. Upgrade to continue chatting..."
                  : currentDoc
                  ? `Ask a question about ${currentDoc.name}...`
                  : "Upload a PDF above to start asking questions..."
              }
              className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 resize-none focus:outline-none disabled:opacity-50 min-h-[24px] max-h-[160px] leading-relaxed"
            />

            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {currentDoc && (
                  <button
                    type="button"
                    disabled={isProcessingDoc || isChatLocked}
                    onClick={() => {
                      const trimmed = inputQuestion.trim();
                      onInputChange(
                        trimmed
                          ? `${trimmed} (on Page ${activePage}) `
                          : `Explain what is on Page ${activePage}`
                      );
                      chatInputRef.current?.focus();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-800/70 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] flex items-center gap-1 transition-colors cursor-pointer text-slate-300 hover:text-white flex-shrink-0"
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
                    disabled={isProcessingDoc || isChatLocked}
                    onClick={onToggleVoiceInput}
                    className={`px-2.5 py-1 rounded-lg text-[11px] flex items-center gap-1 transition-colors cursor-pointer flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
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
                {(viewMode === "chat-focus" || chatWidth >= 560) && (
                  <span className="hidden lg:inline text-[11px] text-slate-500 truncate">
                    Enter to send · Shift+Enter for new line
                  </span>
                )}
              </div>

              {isAiThinking ? (
                <button
                  type="button"
                  onClick={onStopGenerating}
                  className="px-4 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-medium text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer flex-shrink-0"
                  title="Stop generating"
                >
                  <span>Stop</span>
                  <span className="material-symbols-outlined text-[15px]">stop_circle</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!inputQuestion.trim() || !currentDoc || isProcessingDoc || isChatLocked}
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
  );
}
