"use client";

import React from "react";
import type { DocumentData } from "../types";

interface ShareModalProps {
  open: boolean;
  doc: DocumentData | null;
  copiedLink: boolean;
  onCopyLink: (url: string) => void;
  onClose: () => void;
}

export function ShareModal({ open, doc, copiedLink, onCopyLink, onClose }: ShareModalProps) {
  if (!open || !doc) return null;

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/pdf-discuss?doc=${doc.id}`
      : `/pdf-discuss?doc=${doc.id}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in"
    >
      <div className="max-w-md w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
          <h3 id="share-modal-title" className="font-headline-sm text-base font-bold text-slate-100 flex items-center gap-2">
            <span className="material-symbols-outlined text-indigo-400 text-[18px]">share</span>
            <span>Share Document Session</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-4">
          Share access to <span className="text-slate-200 font-medium">{doc.name}</span>.
        </p>

        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2 mb-6">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Document share link"
            className="bg-transparent text-xs text-slate-300 w-full focus:outline-none font-label-code"
          />
          <button
            type="button"
            onClick={() => onCopyLink(shareUrl)}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition-colors cursor-pointer flex-shrink-0"
          >
            {copiedLink ? "Copied!" : "Copy Link"}
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}

interface ExportModalProps {
  open: boolean;
  doc: DocumentData | null;
  onExportMarkdown: () => void;
  onExportJSON: () => void;
  onClose: () => void;
}

export function ExportModal({
  open,
  doc,
  onExportMarkdown,
  onExportJSON,
  onClose,
}: ExportModalProps) {
  if (!open || !doc) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in"
    >
      <div className="max-w-md w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
          <h3 id="export-modal-title" className="font-headline-sm text-base font-bold text-slate-100 flex items-center gap-2">
            <span className="material-symbols-outlined text-cyan-400 text-[18px]">download</span>
            <span>Export Briefing &amp; Citations</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <p className="text-xs text-slate-400 mb-5">
          Select export format for the current conversation and citations for{" "}
          <span className="text-slate-200 font-medium">{doc.name}</span>:
        </p>

        <div className="space-y-2.5 mb-6">
          <button
            type="button"
            onClick={onExportMarkdown}
            className="w-full p-3 rounded-xl bg-slate-900/80 hover:bg-indigo-950/40 border border-slate-800 hover:border-indigo-500/50 flex items-center justify-between text-xs transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-indigo-400 text-[18px]">code</span>
              <span className="font-medium text-slate-200">
                Executive Markdown Summary (.md)
              </span>
            </div>
            <span className="text-[10px] font-label-code text-cyan-400 bg-slate-800 px-2 py-0.5 rounded">
              Download
            </span>
          </button>

          <button
            type="button"
            onClick={onExportJSON}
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
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
}
