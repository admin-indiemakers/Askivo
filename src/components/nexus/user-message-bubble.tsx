import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Eye, FileText, Image as ImageIcon, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AttachedImageItem {
  name: string;
  url: string;
  size?: string | undefined;
  ext?: string | undefined;
}

export interface AttachedDocItem {
  name: string;
  text: string;
  size?: string | undefined;
  fileType?: string | undefined;
}

export interface ParsedUserMessage {
  promptText: string;
  docs: AttachedDocItem[];
  images: AttachedImageItem[];
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function parseUserAttachedText(rawText: string): ParsedUserMessage {
  if (!rawText) return { promptText: "", docs: [], images: [] };

  const images: AttachedImageItem[] = [];
  const docs: AttachedDocItem[] = [];

  // 1. Extract attached images (project logos, screenshots, photos)
  // Handles both [Attached Project Logo / Image: ...] and [Attached Image: ...]
  const imageRegex =
    /\[Attached (?:Project Logo \/ )?Image:\s*([^\]\n]+)\](?:[\s\S]*?(?:Image URL \/ Data|Image URL|Data):\s*(\S+))?(?:[\s\S]*?(?:Please use this image URL or data[^\n.]*\.?|Inspect this image carefully\.[\s\S]*?instead of using the full screenshot as the logo\.?|Please analyze this image to extract[^\n.]*\.?))?/gi;

  let imgMatch;
  while ((imgMatch = imageRegex.exec(rawText)) !== null) {
    const rawName = imgMatch[1]?.trim() || "Uploaded Image";
    const rawUrl = imgMatch[2]?.trim() || "";

    const sizeMatch = rawName.match(/^(.*?)(?:\s*\(([\d.]+\s*(?:KB|MB|GB|bytes|B))\))?$/i);
    const cleanName = (sizeMatch?.[1] || rawName).trim();
    let size = sizeMatch?.[2];

    if (!size && rawUrl.startsWith("data:")) {
      const approxBytes = Math.round((rawUrl.length * 3) / 4);
      size = formatBytes(approxBytes);
    }

    const extMatch = cleanName.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toUpperCase() : "IMAGE";

    images.push({
      name: cleanName,
      url: rawUrl,
      size,
      ext,
    });
  }

  // 2. Extract attached documents
  const docRegex =
    /\[Attached Document:\s*([^\]\n]+)\]\s*--- Document Content ---\s*([\s\S]*?)--- End Document ---/gi;

  let docMatch;
  while ((docMatch = docRegex.exec(rawText)) !== null) {
    const rawName = docMatch[1]?.trim() || "Document";
    const docText = docMatch[2]?.trim() || "";

    const sizeMatch = rawName.match(/^(.*?)(?:\s*\(([\d.]+\s*(?:KB|MB|GB|bytes|B))\))?$/i);
    const cleanName = (sizeMatch?.[1] || rawName).trim();
    let size = sizeMatch?.[2];

    if (!size && docText) {
      size = formatBytes(docText.length);
    }

    const extMatch = cleanName.match(/\.([a-zA-Z0-9]+)$/);
    const fileType = extMatch && extMatch[1] ? extMatch[1].toUpperCase() : "DOC";

    docs.push({
      name: cleanName,
      text: docText,
      size,
      fileType,
    });
  }

  // 3. Clean up the user prompt text: strip all attachment blocks, internal instructions, and raw base64 data
  let promptText = rawText
    .replace(imageRegex, "")
    .replace(docRegex, "")
    .replace(/^Please process the attached file\(s\):?\s*/gi, "")
    .replace(/Please use this image URL or data to update the project logo\/icon using the update_project tool\.?/gi, "")
    .replace(/Inspect this image carefully\.[\s\S]*?instead of using the full screenshot as the logo\.?/gi, "")
    .replace(/Please analyze this image to extract any company name, website URL, branding, or details visible in it\.?/gi, "")
    .replace(/data:image\/[a-zA-Z0-9.+_-]+;base64,[A-Za-z0-9+/=]+/gi, "")
    .replace(/^\s*\[Attached.*?\]\s*$/gm, "")
    .replace(/^\s*(?:Image URL \/ Data|Image URL|Data):\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { promptText, docs, images };
}

export function UserMessageBubble({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const [showExtractedDocs, setShowExtractedDocs] = useState<Record<number, boolean>>({});
  const [previewImage, setPreviewImage] = useState<AttachedImageItem | null>(null);

  const { promptText, docs, images } = useMemo(() => parseUserAttachedText(text), [text]);

  const hasAttachments = docs.length > 0 || images.length > 0;

  return (
    <div className={cn("space-y-2.5", className)}>
      {/* Uploaded Images Display at Top Corner (Small clickable preview + filename + metadata) */}
      {images.length > 0 && (
        <div className="flex flex-wrap items-start gap-2">
          {images.map((img, idx) => (
            <div
              key={idx}
              className="group/img flex w-fit max-w-full items-center gap-2.5 rounded-xl border border-[#E4E4E7] bg-white px-2.5 py-1.5 text-[#171717] shadow-2xs transition-colors hover:bg-[#FAFAFA]"
            >
              {/* Clickable Image Preview Thumbnail */}
              {img.url ? (
                <button
                  type="button"
                  onClick={() => setPreviewImage(img)}
                  className="relative size-10 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-500"
                  title="Click to preview full image"
                >
                  <img
                    src={img.url}
                    alt={img.name}
                    className="size-full object-cover transition-transform duration-200 group-hover/img:scale-105"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover/img:opacity-100 transition-opacity">
                    <Eye className="size-3.5 text-white drop-shadow" />
                  </div>
                </button>
              ) : (
                <div className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] text-[#6B7280]">
                  <ImageIcon className="size-4" />
                </div>
              )}

              {/* File Info & Action */}
              <div className="min-w-0">
                <p className="truncate max-w-[190px] text-xs font-semibold text-[#171717]" title={img.name}>
                  {img.name}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-[#6B7280]">
                  <span className="rounded bg-[#F4F4F5] px-1.5 py-0.5 text-[9px] font-semibold tracking-wide uppercase text-[#4B5563]">
                    {img.ext || "Image"}
                  </span>
                  {img.size && <span>{img.size}</span>}
                  {img.url && (
                    <button
                      type="button"
                      onClick={() => setPreviewImage(img)}
                      className="ml-1 text-[#008080] hover:text-[#006666] underline underline-offset-2 transition-colors cursor-pointer text-[10px] font-medium"
                    >
                      Preview
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Clean User Prompt Text */}
      {promptText ? (
        <div className="whitespace-pre-wrap leading-relaxed text-[13.5px] text-[#171717]">{promptText}</div>
      ) : null}

      {/* Uploaded Documents Display (File icon + filename + filetype + size) */}
      {docs.length > 0 && (
        <div className={cn("space-y-2", promptText && "pt-1")}>
          {docs.map((doc, idx) => {
            const isExtractedOpen = Boolean(showExtractedDocs[idx]);
            const isPdf = doc.fileType === "PDF" || doc.name.toLowerCase().endsWith(".pdf");

            return (
              <div key={idx} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5 rounded-xl border border-[#E4E4E7] bg-white px-3 py-2 text-xs text-[#171717] shadow-2xs">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#F4F4F5]">
                    <FileText className={cn("size-4", isPdf ? "text-rose-600" : "text-[#008080]")} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[#171717]" title={doc.name}>
                      {doc.name}
                    </p>
                    <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[#6B7280]">
                      <span className="rounded bg-[#F4F4F5] px-1 py-0.2 font-semibold uppercase text-[#4B5563]">
                        {doc.fileType || "Document"}
                      </span>
                      {doc.size && <span>{doc.size}</span>}
                    </div>
                  </div>
                </div>

                {/* Optional Extracted Text Toggle */}
                {doc.text && (
                  <button
                    type="button"
                    onClick={() =>
                      setShowExtractedDocs((prev) => ({
                        ...prev,
                        [idx]: !prev[idx],
                      }))
                    }
                    className="inline-flex items-center gap-1 self-start px-1 text-[11px] text-[#6B7280] hover:text-[#171717] transition-colors cursor-pointer"
                  >
                    {isExtractedOpen ? (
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
                )}

                {isExtractedOpen && doc.text && (
                  <div className="max-h-56 overflow-y-auto rounded-xl border border-[#E4E4E7] bg-white p-3 font-mono text-[11px] text-[#374151] whitespace-pre-wrap">
                    {doc.text}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Fallback if both prompt and attachments were somehow empty */}
      {!promptText && !hasAttachments && <div className="whitespace-pre-wrap">{text}</div>}

      {/* Full-Resolution Image Preview Lightbox Modal */}
      {previewImage && (
        <div
          role="dialog"
          aria-label="Image preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-white/15 bg-[#1C1917] p-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-2.5 px-1 text-white">
              <div className="min-w-0">
                <h4 className="truncate text-xs font-semibold text-white/95">{previewImage.name}</h4>
                {previewImage.size && (
                  <p className="text-[10px] text-white/60">{previewImage.size}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                title="Close preview"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-3 flex max-h-[75vh] items-center justify-center overflow-hidden rounded-xl bg-black/50 p-2">
              <img
                src={previewImage.url}
                alt={previewImage.name}
                className="max-h-[70vh] w-auto max-w-full rounded-lg object-contain shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
