"use client";

import React from "react";

interface FormattedMessageProps {
  text: string;
  onPageClick?: (page: number, docId?: string) => void;
}

/* ---------------- inline rendering ---------------- */

const INLINE_TOKEN_RE =
  /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\[[^\]]*Page\s*\d+[^\]]*\]|\[\d+\]|\[Page\s+\d+\]|\bPage\s+\d+\b|https?:\/\/[^\s)]+|\$[^$\n]+\$)/gi;

function renderInline(line: string, onPageClick?: (page: number, docId?: string) => void, keyPrefix = "inl"): React.ReactNode[] {
  const parts = line.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;

    // bold
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={key} className="font-semibold text-white">{part.slice(2, -2)}</strong>;
    }
    // italic
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2 && !part.startsWith("**")) {
      return <em key={key} className="italic text-slate-200">{part.slice(1, -1)}</em>;
    }
    // inline code
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={key} className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700/70 text-cyan-300 font-label-code text-[12px]">{part.slice(1, -1)}</code>;
    }
    // markdown link [text](url)
    const mdLink = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (mdLink) {
      const label = mdLink[1];
      const url = mdLink[2];
      // linked page reference inside label?
      const pageInLabel = label.match(/Page\s+(\d+)/i);
      if (pageInLabel) {
        return <PagePill key={key} page={Number(pageInLabel[1])} onPageClick={onPageClick} />;
      }
      return <a key={key} href={url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:text-cyan-200 underline underline-offset-2 break-words">{label}</a>;
    }
    // bare URL
    if (/^https?:\/\//.test(part)) {
      return <a key={key} href={part} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:text-cyan-200 underline underline-offset-2 break-all">{part}</a>;
    }
    // inline math $...$
    if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
      return <code key={key} className="px-1 py-0.5 rounded bg-slate-900 border border-slate-800 text-violet-300 font-label-code text-[12px]" title="Math">{part.slice(1, -1)}</code>;
    }
    // clickable [Page X]
    const pageMatch = part.match(/\[Page\s+(\d+)\]/i);
    if (pageMatch) {
      return <PagePill key={key} page={Number(pageMatch[1])} onPageClick={onPageClick} />;
    }
    // multi-doc citation containing Page N
    const anyPage = part.match(/Page\s+(\d+)/i);
    if (anyPage && /^\[.*\]$/.test(part.trim())) {
      return <PagePill key={key} page={Number(anyPage[1])} label={part.replace(/^\[|\]$/g, "")} onPageClick={onPageClick} />;
    }
    // numeric reference [1]
    const numMatch = part.match(/^\[(\d+)\]$/);
    if (numMatch) {
      return <sup key={key} className="px-1 py-0.5 rounded bg-indigo-950/80 border border-indigo-500/40 text-cyan-300 font-label-code text-[10px] align-super">{numMatch[1]}</sup>;
    }
    // bare "Page X"
    const barePage = part.match(/^Page\s+(\d+)$/i);
    if (barePage) {
      return <PagePill key={key} page={Number(barePage[1])} onPageClick={onPageClick} />;
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

function PagePill({ page, label, onPageClick }: { page: number; label?: string; onPageClick?: (page: number, docId?: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onPageClick?.(page)}
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-950/80 hover:bg-indigo-800/80 border border-indigo-500/40 text-cyan-300 hover:text-white text-[11px] font-label-code align-baseline transition-colors cursor-pointer"
      title={`Jump to Page ${page}`}
    >
      <span>{label || `Page ${page}`}</span>
    </button>
  );
}

/* ---------------- block parsing ---------------- */

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed);
}
function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {}
      }}
      className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[10px] font-label-code text-slate-300 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
      title="Copy code"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

export default function FormattedMessage({ text, onPageClick }: FormattedMessageProps) {
  const src = (text || "").replace(/\r\n/g, "\n");
  const lines = src.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) { i += 1; continue; }

    // fenced code block ```lang ... ```
    const fence = trimmed.match(/^```(\w+)?\s*$/);
    if (fence) {
      const lang = fence[1] || "";
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) { body.push(lines[i]); i += 1; }
      i += 1; // skip closing fence
      const code = body.join("\n");
      blocks.push(
        <div key={`code-${i}`} className="my-3 rounded-xl border border-slate-800 bg-slate-950/90 overflow-hidden relative group">
          <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900/80 border-b border-slate-800 text-[10px] font-label-code text-slate-400">
            <span>{lang || "code"}</span>
          </div>
          <CopyButton value={code} />
          <pre className="p-3 overflow-x-auto text-[12.5px] leading-relaxed text-slate-200 font-label-code"><code>{code}</code></pre>
        </div>
      );
      continue;
    }

    // display math $$...$$
    if (trimmed.startsWith("$$")) {
      const single = trimmed.replace(/^\$\$|\$\$$/g, "").trim();
      const body: string[] = [];
      let math = single;
      if (!(trimmed.endsWith("$$") && trimmed.length > 4)) {
        i += 1;
        while (i < lines.length && !lines[i].trim().endsWith("$$")) { body.push(lines[i]); i += 1; }
        if (i < lines.length) { body.push(lines[i].trim().replace(/\$\$$/, "")); }
        math = [single, ...body].join("\n").trim();
        i += 1;
      } else { i += 1; }
      blocks.push(<div key={`math-${i}`} className="my-3 p-3 rounded-xl border border-slate-800 bg-slate-900/60 font-label-code text-[13px] text-violet-200 overflow-x-auto">{math}</div>);
      continue;
    }

    // horizontal rule
    if (/^(---+|\*\*\*+|___+)$/.test(trimmed)) { blocks.push(<hr key={`hr-${i}`} className="border-slate-800 my-4" />); i += 1; continue; }

    // blockquote
    if (trimmed.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) { quote.push(lines[i].trim().replace(/^>\s?/, "")); i += 1; }
      blocks.push(<blockquote key={`q-${i}`} className="my-3 pl-3 border-l-2 border-indigo-500/50 text-slate-300 italic">{renderInline(quote.join(" "), onPageClick, `q-${i}`)}</blockquote>);
      continue;
    }

    // headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const cls =
        level === 1 ? "text-lg font-bold text-white mt-4 mb-2" :
        level === 2 ? "text-base font-bold text-indigo-100 mt-4 mb-1.5" :
        level === 3 ? "text-sm font-semibold text-cyan-200 mt-3 mb-1" :
        "text-[13px] font-semibold text-slate-200 mt-2.5 mb-1";
      blocks.push(<div key={`h-${i}`} className={cls}>{renderInline(content, onPageClick, `h-${i}`)}</div>);
      i += 1; continue;
    }

    // markdown table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|")) { rows.push(splitTableRow(lines[i])); i += 1; }
      blocks.push(
        <div key={`tbl-${i}`} className="my-3 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
          <table className="w-full text-left border-collapse text-xs">
            <thead><tr className="border-b border-slate-800 bg-slate-900/80 text-slate-200">{headers.map((h, hIdx) => <th key={hIdx} className="px-3 py-2 font-semibold">{renderInline(h, onPageClick, `th-${i}-${hIdx}`)}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-300">{rows.map((row, rIdx) => <tr key={rIdx} className="hover:bg-slate-900/40">{headers.map((_, cIdx) => <td key={cIdx} className="px-3 py-2 align-top">{renderInline(row[cIdx] ?? "", onPageClick, `td-${i}-${rIdx}-${cIdx}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
      continue;
    }

    // unordered list (with nesting)
    if (/^[-*+•]\s+/.test(trimmed)) {
      const items: { text: string; depth: number }[] = [];
      const startIdx = i;
      while (i < lines.length && /^\s*[-*+•]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)[-*+•]\s+(.*)$/)!;
        items.push({ text: m[2], depth: Math.min(3, Math.floor(m[1].replace(/\t/g, "  ").length / 2)) });
        i += 1;
      }
      blocks.push(<ul key={`ul-${startIdx}`} className="space-y-1 my-2">{renderList(items, onPageClick, `ul-${startIdx}`)}</ul>);
      continue;
    }

    // ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: { text: string; depth: number }[] = [];
      const startIdx = i;
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)\d+[.)]\s+(.*)$/)!;
        items.push({ text: m[2], depth: Math.min(3, Math.floor(m[1].replace(/\t/g, "  ").length / 2)) });
        i += 1;
      }
      blocks.push(<ol key={`ol-${startIdx}`} className="space-y-1 my-2 list-decimal pl-5 marker:text-cyan-400 marker:font-semibold">{items.map((it, idx) => <li key={idx} className="leading-relaxed text-slate-200" style={{ marginLeft: it.depth * 12 }}>{renderInline(it.text, onPageClick, `ol-${startIdx}-${idx}`)}</li>)}</ol>);
      continue;
    }

    // regular paragraph (group consecutive plain lines)
    const paraLines: string[] = [];
    const startIdx = i;
    while (
      i < lines.length && lines[i].trim() !== "" &&
      !/^```/.test(lines[i].trim()) && !lines[i].trim().startsWith("$$") &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) && !/^[-*+•]\s+/.test(lines[i].trim()) &&
      !/^\s*[-*+•]\s+/.test(lines[i]) && !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^(---+|\*\*\*+|___+)$/.test(lines[i].trim()) && !lines[i].trim().startsWith(">") &&
      !(lines[i].trim().includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) { paraLines.push(lines[i].trim()); i += 1; }

    blocks.push(<p key={`p-${startIdx}`} className="leading-relaxed text-slate-200 my-1.5">{renderInline(paraLines.join(" "), onPageClick, `p-${startIdx}`)}</p>);
  }

  return <div className="space-y-1.5 text-sm leading-relaxed break-words">{blocks}</div>;
}

function renderList(items: { text: string; depth: number }[], onPageClick: ((page: number, docId?: string) => void) | undefined, keyPrefix: string): React.ReactNode[] {
  return items.map((it, idx) => (
    <li key={`${keyPrefix}-${idx}`} className="leading-relaxed text-slate-200 list-disc marker:text-indigo-400" style={{ marginLeft: 16 + it.depth * 12 }}>
      {renderInline(it.text, onPageClick, `${keyPrefix}-${idx}`)}
    </li>
  ));
}
