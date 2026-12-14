"use client";

import React from "react";

interface UploadModalProps {
  open: boolean;
  isUploading: boolean;
  uploadError: string | null;
  uploadProgressPercent: number;
  uploadProgressText: string;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  pendingProtectedFile: File | null;
  pdfPassword: string;
  onPdfPasswordChange: (value: string) => void;
  onSubmitProtectedFile: () => void;
  onClearProtectedFile: () => void;
  onClose: () => void;
  onFileSelected: (file: File) => void;
  onOpenUpgrade: () => void;
}

export default function UploadModal({
  open,
  isUploading,
  uploadError,
  uploadProgressPercent,
  uploadProgressText,
  fileInputRef,
  pendingProtectedFile,
  pdfPassword,
  onPdfPasswordChange,
  onSubmitProtectedFile,
  onClearProtectedFile,
  onClose,
  onFileSelected,
  onOpenUpgrade,
}: UploadModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in"
    >
      <div className="max-w-lg w-full bg-[#0e121d] border border-slate-800 rounded-3xl p-6 shadow-2xl relative">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800 mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center text-indigo-300">
              <span className="material-symbols-outlined text-[20px]">upload_file</span>
            </div>
            <div>
              <h3 id="upload-modal-title" className="font-headline-sm text-base font-bold text-slate-100">
                Upload PDF Document
              </h3>
              <p className="text-xs text-slate-400">
                Prepare your document for instant Q&amp;A and page references
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            aria-label="Close upload modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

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
            if (file) onFileSelected(file);
          }}
        />

        {uploadError && (
          <div className="mb-4 p-3 rounded-xl bg-red-950/50 border border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-red-400 text-[16px]">error</span>
              <span>{uploadError}</span>
            </div>
            {/limit|pages|plan|quota/i.test(uploadError) &&
              !/rate[- ]?limit|temporarily|60 seconds|resource_exhausted/i.test(uploadError) && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-[11px] font-semibold cursor-pointer"
              >
                Upgrade Plan
              </button>
            )}
          </div>
        )}

        {pendingProtectedFile && !isUploading ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pdfPassword.trim()) onSubmitProtectedFile();
            }}
            className="border border-amber-500/40 bg-amber-950/15 rounded-2xl p-6 mb-6 space-y-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
                <span className="material-symbols-outlined text-[22px]">lock</span>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-100 truncate">
                  {pendingProtectedFile.name}
                </div>
                <p className="text-xs text-slate-400">
                  Enter the PDF password to unlock and index this document
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="pdf-password-input" className="sr-only">
                PDF Password
              </label>
              <input
                id="pdf-password-input"
                type="password"
                autoFocus
                value={pdfPassword}
                onChange={(e) => onPdfPasswordChange(e.target.value)}
                placeholder="Enter PDF password..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700 focus:border-indigo-500 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={onClearProtectedFile}
                className="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-2 cursor-pointer"
              >
                Choose another file
              </button>
              <button
                type="submit"
                disabled={!pdfPassword.trim()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-medium text-xs shadow-md transition-all cursor-pointer"
              >
                Unlock &amp; Upload
              </button>
            </div>
          </form>
        ) : (
        <div
          onClick={() => {
            if (!isUploading) fileInputRef.current?.click();
          }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (isUploading) return;
            const file = e.dataTransfer.files?.[0];
            if (file) onFileSelected(file);
          }}
          className={`border-2 border-dashed rounded-2xl p-8 text-center transition-all mb-6 group ${
            isUploading
              ? "border-cyan-500/70 bg-cyan-950/20 cursor-wait"
              : "border-slate-700 hover:border-indigo-500 bg-slate-900/40 hover:bg-slate-900/80 cursor-pointer"
          }`}
        >
          {isUploading ? (
            <div className="flex flex-col items-center justify-center space-y-4 w-full max-w-sm mx-auto">
              <div className="flex items-center justify-between w-full text-xs font-label-code">
                <span className="text-cyan-300 font-semibold flex items-center gap-2">
                  <span className="w-3.5 h-3.5 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                  Processing PDF
                </span>
                <span className="text-white font-bold text-sm tabular-nums">
                  {uploadProgressPercent}%
                </span>
              </div>

              <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700/80">
                <div
                  className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-400 transition-all duration-300 ease-out rounded-full"
                  style={{ width: `${uploadProgressPercent}%` }}
                />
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
        )}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          {(!pendingProtectedFile || isUploading) && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-medium text-xs shadow-md transition-all cursor-pointer"
            >
              {isUploading ? `Uploading (${uploadProgressPercent}%)` : "Select File"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
