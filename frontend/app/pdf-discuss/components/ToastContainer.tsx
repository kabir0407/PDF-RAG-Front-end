"use client";

import React from "react";
import type { ToastItem } from "../types";

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export default function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const styles =
          toast.type === "error"
            ? "bg-red-950/95 border-red-500/40 text-red-100"
            : toast.type === "success"
            ? "bg-emerald-950/95 border-emerald-500/40 text-emerald-100"
            : "bg-slate-900/95 border-indigo-500/40 text-slate-100";

        const icon =
          toast.type === "error"
            ? "error"
            : toast.type === "success"
            ? "check_circle"
            : "info";

        const iconColor =
          toast.type === "error"
            ? "text-red-400"
            : toast.type === "success"
            ? "text-emerald-400"
            : "text-cyan-400";

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-xl border shadow-2xl backdrop-blur-md text-xs ${styles}`}
          >
            <span className={`material-symbols-outlined text-[18px] shrink-0 ${iconColor}`}>
              {icon}
            </span>
            <span className="flex-1 leading-relaxed">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="p-0.5 rounded text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
