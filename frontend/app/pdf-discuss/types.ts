import React from "react";

export interface DocumentPage {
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

export interface DocumentData {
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

export interface SearchResult {
  text: string;
  page: number;
  section: string;
  score: number;
}

export interface ApiPagePayload {
  title?: string;
  text?: string;
  paragraphs?: string[];
  tableData?: { headers: string[]; rows: string[][] } | null;
}

export interface ApiDocumentPayload {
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

export interface ToastItem {
  id: string;
  type: "error" | "info" | "success";
  message: string;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function renderHighlightedText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, "gi");
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === trimmed.toLowerCase()
      ? React.createElement(
          "mark",
          { key: idx, className: "bg-amber-400/30 text-amber-100 px-0.5 rounded" },
          part
        )
      : part
  );
}

export function mapApiDocument(d: ApiDocumentPayload, uploadDateLabel = "Uploaded File"): DocumentData {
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
