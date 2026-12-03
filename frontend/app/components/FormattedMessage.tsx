"use client";

import React from "react";

interface FormattedMessageProps {
  text: string;
  onPageClick?: (page: number) => void;
}

const INLINE_TOKEN_RE = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[Page\s+\d+\])/gi;

function renderInline(
  line: string,
  onPageClick?: (page: number) => void,
  keyPrefix = "inl"
): React.ReactNode[] {
  const parts = line.split(INLINE_TOKEN_RE);

  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={key} className="italic text-slate-200">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700/70 text-cyan-300 font-label-code text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const pageMatch = part.match(/^\[Page\s+(\d+)\]$/i);
    if (pageMatch) {
      const pageNum = Number(pageMatch[1]);
      return (
        <button
          key={key}
          type="button"
          onClick={() => onPageClick?.(pageNum)}
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-950/80 hover:bg-indigo-800/80 border border-indigo-500/40 text-cyan-300 hover:text-white text-[11px] font-label-code align-baseline transition-colors cursor-pointer"
          title={`Jump to Page ${pageNum}`}
        >
          <span>Page {pageNum}</span>
        </button>
      );
    }

    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed);
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/**
 * Renders structured AI markdown replies (headings, lists, tables, bold text,
 * and clickable [Page X] references) into clean, readable HTML blocks.
 */
export default function FormattedMessage({ text, onPageClick }: FormattedMessageProps) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal divider
    if (/^---+$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="border-slate-800 my-3" />);
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const headingClass =
        level === 1
          ? "text-base font-bold text-white mt-3 mb-1.5"
          : level === 2
          ? "text-sm font-bold text-indigo-200 mt-3 mb-1"
          : "text-xs sm:text-sm font-semibold text-cyan-300 mt-2.5 mb-1";
      blocks.push(
        <div key={`h-${i}`} className={headingClass}>
          {renderInline(content, onPageClick, `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/80 text-slate-200">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold">
                    {renderInline(h, onPageClick, `th-${i}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-300">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-900/40">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 align-top">
                      {renderInline(row[cIdx] ?? "", onPageClick, `td-${i}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list (* or -)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${startIdx}`} className="space-y-1.5 pl-4 list-disc marker:text-indigo-400">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed text-slate-200">
              {renderInline(item, onPageClick, `ul-${startIdx}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${startIdx}`}
          className="space-y-1.5 pl-5 list-decimal marker:text-cyan-400 marker:font-semibold"
        >
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed text-slate-200">
              {renderInline(item, onPageClick, `ol-${startIdx}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph (group consecutive plain lines)
    const paraLines: string[] = [];
    const startIdx = i;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^---+$/.test(lines[i].trim()) &&
      !(lines[i].trim().includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }

    blocks.push(
      <p key={`p-${startIdx}`} className="leading-relaxed text-slate-200">
        {renderInline(paraLines.join(" "), onPageClick, `p-${startIdx}`)}
      </p>
    );
  }

  return <div className="space-y-2.5 text-xs sm:text-[13px]">{blocks}</div>;
}
