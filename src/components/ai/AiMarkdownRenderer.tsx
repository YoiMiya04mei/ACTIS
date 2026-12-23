"use client";

import React, { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

interface AiMarkdownRendererProps {
  content: string;
  onLoadCommandToConsole?: (commandBlock: string) => void;
}

type Segment =
  | { type: "text"; value: string }
  | { type: "code"; lang: string; value: string };

function splitCodeBlocks(markdown: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(markdown)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: "text",
        value: markdown.slice(lastIndex, match.index),
      });
    }
    segments.push({
      type: "code",
      lang: (match[1] || "cli").toLowerCase(),
      value: match[2].replace(/\n$/, ""),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < markdown.length) {
    segments.push({ type: "text", value: markdown.slice(lastIndex) });
  }

  return segments;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = tokenRegex.exec(text)) !== null) {
    if (m.index > lastIdx) {
      parts.push(text.slice(lastIdx, m.index));
    }
    const token = m[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={m.index}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] border border-slate-200/70 dark:border-slate-700"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={m.index} className="font-bold text-slate-900 dark:text-white">
          {token.slice(2, -2)}
        </strong>
      );
    }
    lastIdx = m.index + token.length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }

  return parts;
}

function TextSegmentView({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }

        if (/^#{1,3}\s+/.test(line)) {
          const cleanHeading = line.replace(/^#{1,3}\s+/, "");
          return (
            <h4
              key={idx}
              className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white pt-1.5"
            >
              {renderInlineFormatting(cleanHeading)}
            </h4>
          );
        }

        if (/^[-*•]\s+/.test(line.trim())) {
          const body = line.trim().replace(/^[-*•]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-indigo-500 font-bold mt-0.5">&bull;</span>
              <span className="flex-1">{renderInlineFormatting(body)}</span>
            </div>
          );
        }

        const numMatch = line.trim().match(/^(\d+[.)])\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                {numMatch[1]}
              </span>
              <span className="flex-1">{renderInlineFormatting(numMatch[2])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}

export const AiMarkdownRenderer: React.FC<AiMarkdownRendererProps> = ({
  content,
  onLoadCommandToConsole,
}) => {
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const segments = splitCodeBlocks(content || "");

  const handleCopy = async (code: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-2.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 break-words">
      {segments.map((seg, idx) =>
        seg.type === "text" ? (
          <TextSegmentView key={idx} text={seg.value} />
        ) : (
          <div
            key={idx}
            className="rounded-xl overflow-hidden border border-slate-700 bg-slate-950 text-slate-100 shadow-xs my-2"
          >
            <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 text-[10px]">
              <span className="font-mono font-bold uppercase tracking-wider text-slate-400">
                {seg.lang || "cli"}
              </span>
              <div className="flex items-center gap-1.5">
                {onLoadCommandToConsole && (
                  <button
                    type="button"
                    onClick={() => onLoadCommandToConsole(seg.value)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 border border-indigo-500/40 font-semibold cursor-pointer transition"
                    title="Muat perintah ini ke Konsol SSH di sebelah kanan"
                  >
                    <Terminal className="w-3 h-3" />
                    <span>Muat ke Konsol</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopy(seg.value, idx)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer transition"
                >
                  {copiedIdx === idx ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Salin</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <pre className="p-3 overflow-x-auto text-[11px] font-mono leading-relaxed text-emerald-300 whitespace-pre">
              {seg.value}
            </pre>
          </div>
        )
      )}
    </div>
  );
};
