import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, FileText } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ParsedUserMessage {
  promptText: string;
  docs: Array<{ name: string; text: string }>;
}

export function parseUserAttachedText(rawText: string): ParsedUserMessage {
  if (!rawText) return { promptText: "", docs: [] };

  const docRegex =
    /\[Attached Document:\s*([^\]]+)\]\s*--- Document Content ---\s*([\s\S]*?)--- End Document ---/g;
  const docs: Array<{ name: string; text: string }> = [];

  let match;
  while ((match = docRegex.exec(rawText)) !== null) {
    docs.push({
      name: match[1].trim(),
      text: match[2].trim(),
    });
  }

  const promptText = rawText.replace(docRegex, "").trim();
  return { promptText, docs };
}

export function UserMessageBubble({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const [showExtracted, setShowExtracted] = useState(false);
  const { promptText, docs } = useMemo(() => parseUserAttachedText(text), [text]);

  return (
    <div className={className}>
      {/* User's typed prompt */}
      {promptText ? (
        <div className="whitespace-pre-wrap">{promptText}</div>
      ) : docs.length > 0 ? (
        <div className="text-white/80 italic text-xs mb-1">Attached document for analysis:</div>
      ) : null}

      {/* Attached Document Chips */}
      {docs.length > 0 && (
        <div className={cn("space-y-2", promptText && "mt-2.5 pt-2.5 border-t border-white/10")}>
          {docs.map((doc, idx) => (
            <div key={idx} className="flex flex-col gap-1.5">
              <div className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-1.5 text-xs text-white/95 border border-white/15 shadow-2xs">
                <FileText className="size-3.5 text-rose-300 shrink-0" />
                <span className="font-medium truncate max-w-[200px] sm:max-w-[320px]">{doc.name}</span>
                <span className="text-[10px] text-white/50 ml-auto shrink-0 font-normal">
                  Attached PDF
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowExtracted((v) => !v)}
                className="text-[11px] text-white/50 hover:text-white/80 transition-colors inline-flex items-center gap-1 self-start cursor-pointer px-0.5"
              >
                {showExtracted ? (
                  <>
                    <ChevronUp className="size-3" />
                    <span>Hide extracted text</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-3" />
                    <span>View extracted document text ({doc.text.length.toLocaleString()} chars)</span>
                  </>
                )}
              </button>
              {showExtracted && (
                <div className="max-h-56 overflow-y-auto rounded-lg bg-black/40 p-2.5 text-[11px] text-white/70 font-mono whitespace-pre-wrap border border-white/10">
                  {doc.text}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Fallback if both are empty */}
      {!promptText && docs.length === 0 && <div className="whitespace-pre-wrap">{text}</div>}
    </div>
  );
}
