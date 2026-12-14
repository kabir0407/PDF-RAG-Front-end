"use client";

import React from "react";
import type { DocumentData } from "../types";

interface DeleteConfirmModalProps {
  doc: DocumentData | null;
  deletingDocId: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeleteConfirmModal({
  doc,
  deletingDocId,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  if (!doc) return null;

  const isDeleting = Boolean(deletingDocId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in"
    >
      <div className="max-w-md w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-4">
          <h3 id="delete-modal-title" className="font-headline-sm text-base font-bold text-slate-100 flex items-center gap-2">
            <span className="material-symbols-outlined text-red-400 text-[20px]">
              delete_forever
            </span>
            <span>Delete Uploaded PDF</span>
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            aria-label="Close delete confirmation"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed mb-6">
          Are you sure you want to permanently delete{" "}
          <span className="text-white font-semibold">{doc.name}</span>? This will remove the file
          and its saved search data. This action cannot be undone.
        </p>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              {isDeleting ? "hourglass_top" : "delete"}
            </span>
            <span>{isDeleting ? "Deleting..." : "Delete PDF"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
