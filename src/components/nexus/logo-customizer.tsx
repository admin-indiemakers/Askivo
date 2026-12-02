import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { fetchImageAsDataUrlFn } from "@/lib/saas.functions";
import {
  Check,
  Crop,
  Eraser,
  RotateCw,
  Scissors,
  Sparkles,
  Upload,
  ZoomIn,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import askivoMark from "@/assets/askivo-mark.png";

type CropShape = "square" | "rounded" | "circle";
type BgFill = "transparent" | "white" | "dark";

interface LogoCustomizerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSrc: string;
  onApply: (dataUrl: string) => void;
  title?: string;
}

function drawLogoToCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  opts: {
    size: number;
    zoom: number;
    offsetX: number;
    offsetY: number;
    rotation: number;
    paddingPct: number;
    shape: CropShape;
    bgFill: BgFill;
    removeBg: boolean;
    bgTolerance: number;
  },
) {
  const { size, zoom, offsetX, offsetY, rotation, paddingPct, shape, bgFill, removeBg, bgTolerance } =
    opts;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);

  // Clip to selected crop shape
  ctx.save();
  ctx.beginPath();
  if (shape === "circle") {
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  } else if (shape === "rounded") {
    const r = size * 0.18;
    ctx.roundRect(0, 0, size, size, r);
  } else {
    ctx.rect(0, 0, size, size);
  }
  ctx.clip();

  if (bgFill === "white") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, size, size);
  } else if (bgFill === "dark") {
    ctx.fillStyle = "#111111";
    ctx.fillRect(0, 0, size, size);
  }

  // Draw image onto an offscreen canvas first if background removal is active
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = img.naturalWidth || img.width || 256;
  srcCanvas.height = img.naturalHeight || img.height || 256;
  const sCtx = srcCanvas.getContext("2d");
  if (sCtx) {
    sCtx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);
    if (removeBg) {
      const imgData = sCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
      const d = imgData.data;
      const w = srcCanvas.width;
      const h = srcCanvas.height;

      // Sample 4 corners to detect the backdrop color
      const corners = [
        0,
        (w - 1) * 4,
        (h - 1) * w * 4,
        ((h - 1) * w + (w - 1)) * 4,
      ];
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let count = 0;
      for (const idx of corners) {
        const a = d[idx + 3] ?? 0;
        if (a > 20) {
          sr += d[idx] ?? 255;
          sg += d[idx + 1] ?? 255;
          sb += d[idx + 2] ?? 255;
          count += 1;
        }
      }
      const refR = count > 0 ? sr / count : 255;
      const refG = count > 0 ? sg / count : 255;
      const refB = count > 0 ? sb / count : 255;
      const maxDist = bgTolerance * 2.2;
      const softDist = maxDist * 1.35;

      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] ?? 0;
        const g = d[i + 1] ?? 0;
        const b = d[i + 2] ?? 0;
        const a = d[i + 3] ?? 255;
        if (a === 0) continue;
        const dist = Math.sqrt((r - refR) ** 2 + (g - refG) ** 2 + (b - refB) ** 2);
        if (dist <= maxDist) {
          d[i + 3] = 0;
        } else if (dist < softDist) {
          const ratio = (dist - maxDist) / (softDist - maxDist);
          d[i + 3] = Math.round(a * ratio);
        }
      }
      sCtx.putImageData(imgData, 0, 0);
    }
  }

  const padPx = (size * paddingPct) / 100;
  const drawArea = size - padPx * 2;
  const iw = srcCanvas.width;
  const ih = srcCanvas.height;
  const baseScale = Math.min(drawArea / iw, drawArea / ih) * zoom;

  ctx.translate(size / 2 + offsetX, size / 2 + offsetY);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(srcCanvas, (-iw * baseScale) / 2, (-ih * baseScale) / 2, iw * baseScale, ih * baseScale);
  ctx.restore();
}

export function LogoCustomizerDialog({
  open,
  onOpenChange,
  initialSrc,
  onApply,
  title = "Customize Workspace Logo",
}: LogoCustomizerDialogProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fetchProxyImage = useServerFn(fetchImageAsDataUrlFn);
  const [src, setSrc] = useState(initialSrc);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [paddingPct, setPaddingPct] = useState(8);
  const [shape, setShape] = useState<CropShape>("rounded");
  const [bgFill, setBgFill] = useState<BgFill>("transparent");
  const [removeBg, setRemoveBg] = useState(false);
  const [bgTolerance, setBgTolerance] = useState(32);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

  useEffect(() => {
    if (open) {
      setSrc(initialSrc);
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      setRotation(0);
      setPaddingPct(8);
      setShape("rounded");
      setBgFill("transparent");
      setRemoveBg(false);
      setBgTolerance(32);
      setLoadError(null);
    }
  }, [open, initialSrc]);

  useEffect(() => {
    if (!open || !src) {
      setImgEl(null);
      setLoadingImage(false);
      return;
    }
    let cancelled = false;
    const isRemote = /^https?:\/\//i.test(src);
    setLoadingImage(true);
    setLoadError(null);

    const img = new Image();
    if (isRemote) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (cancelled) return;
      setImgEl(img);
      setLoadError(null);
      setLoadingImage(false);
    };
    img.onerror = async () => {
      if (cancelled) return;
      if (isRemote) {
        try {
          const res = await fetchProxyImage({ data: { url: src } });
          if (!cancelled && res?.dataUrl) {
            setSrc(res.dataUrl);
            return;
          }
        } catch {
          // fall through to error message
        }
      }
      if (!cancelled) {
        setImgEl(null);
        setLoadingImage(false);
        setLoadError("Could not load this image for editing. Upload a local image file instead.");
      }
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [open, src, fetchProxyImage]);

  const renderPreview = useCallback(() => {
    if (!canvasRef.current || !imgEl) return;
    try {
      drawLogoToCanvas(canvasRef.current, imgEl, {
        size: 240,
        zoom,
        offsetX,
        offsetY,
        rotation,
        paddingPct,
        shape,
        bgFill,
        removeBg,
        bgTolerance,
      });
    } catch {
      setLoadError("Browser security blocked pixel editing for this remote URL. Upload a local file instead.");
    }
  }, [imgEl, zoom, offsetX, offsetY, rotation, paddingPct, shape, bgFill, removeBg, bgTolerance]);

  useEffect(() => {
    renderPreview();
  }, [renderPreview]);

  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Image must be under 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (dataUrl) {
        setSrc(dataUrl);
        setZoom(1);
        setOffsetX(0);
        setOffsetY(0);
        setRotation(0);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleApply = () => {
    if (!imgEl) {
      toast.error("Upload or select a valid image first.");
      return;
    }
    try {
      const exportCanvas = document.createElement("canvas");
      drawLogoToCanvas(exportCanvas, imgEl, {
        size: 256,
        zoom,
        offsetX: (offsetX / 240) * 256,
        offsetY: (offsetY / 240) * 256,
        rotation,
        paddingPct,
        shape,
        bgFill,
        removeBg,
        bgTolerance,
      });
      const outUrl = exportCanvas.toDataURL("image/png");
      onApply(outUrl);
      onOpenChange(false);
    } catch {
      toast.error("Could not export this remote image due to CORS. Please upload the logo file directly.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl rounded-[24px] border-[#EAE4D9] bg-[#FAF8F5]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-[#171717]">
            <Crop className="size-4 text-[#008080]" />
            {title}
          </DialogTitle>
          <DialogDescription className="text-xs text-[#6B7280]">
            Crop, zoom, rotate, adjust padding, or remove solid backgrounds cleanly before saving.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          onChange={handlePickFile}
        />

        <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-5 py-2">
          {/* Preview Canvas */}
          <div className="flex flex-col items-center gap-3">
            <div
              className="relative size-[240px] rounded-2xl border border-[#DDD7CB] overflow-hidden flex items-center justify-center select-none shadow-inner"
              style={{
                backgroundImage:
                  "linear-gradient(45deg, #eeeae2 25%, transparent 25%), linear-gradient(-45deg, #eeeae2 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #eeeae2 75%), linear-gradient(-45deg, transparent 75%, #eeeae2 75%)",
                backgroundSize: "16px 16px",
                backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
              }}
              onPointerDown={(e) => {
                if (!imgEl) return;
                setDragging(true);
                dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offsetX, oy: offsetY };
              }}
              onPointerMove={(e) => {
                if (!dragging) return;
                setOffsetX(dragStartRef.current.ox + (e.clientX - dragStartRef.current.x));
                setOffsetY(dragStartRef.current.oy + (e.clientY - dragStartRef.current.y));
              }}
              onPointerUp={() => setDragging(false)}
              onPointerLeave={() => setDragging(false)}
            >
              {imgEl ? (
                <canvas
                  ref={canvasRef}
                  className={cn("size-[240px]", dragging ? "cursor-grabbing" : "cursor-grab")}
                />
              ) : (
                <div className="p-4 text-center text-xs text-[#6B7280] space-y-2">
                  <p>{loadingImage ? "Loading image for editing…" : loadError || "Choose an image file to start customizing."}</p>
                </div>
              )}
            </div>
            <p className="text-[11px] text-[#6B7280]">Drag preview to reposition</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-8 rounded-lg border-[#E9E4DC] bg-white text-xs"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3.5 mr-1.5 text-[#008080]" />
              Choose Another Image
            </Button>
          </div>

          {/* Controls */}
          <div className="space-y-4 text-xs">
            {/* Crop Shape */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[#171717]">Crop Shape</Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "rounded", label: "Rounded" },
                    { id: "circle", label: "Circle" },
                    { id: "square", label: "Square" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setShape(s.id)}
                    className={cn(
                      "h-8 rounded-lg border text-xs font-medium transition-colors cursor-pointer",
                      shape === s.id
                        ? "border-[#008080] bg-[#008080]/10 text-[#008080]"
                        : "border-[#E9E4DC] bg-white text-[#555] hover:bg-[#FAF6EE]",
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Zoom & Rotation */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-[#171717] flex items-center gap-1.5">
                  <ZoomIn className="size-3.5 text-[#008080]" />
                  Zoom ({zoom.toFixed(2)}x)
                </Label>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[11px] rounded-md bg-white"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                  >
                    <RotateCw className="size-3 mr-1" />
                    Rotate 90°
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => {
                      setZoom(1);
                      setOffsetX(0);
                      setOffsetY(0);
                      setRotation(0);
                      setPaddingPct(8);
                    }}
                  >
                    Reset
                  </Button>
                </div>
              </div>
              <input
                type="range"
                min="0.5"
                max="3"
                step="0.05"
                value={zoom}
                onChange={(e) => setZoom(parseFloat(e.target.value))}
                className="w-full accent-[#008080]"
              />
            </div>

            {/* Padding */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-[#171717]">Inner Padding</Label>
                <span className="text-[11px] text-[#6B7280]">{paddingPct}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="30"
                step="1"
                value={paddingPct}
                onChange={(e) => setPaddingPct(parseInt(e.target.value, 10))}
                className="w-full accent-[#008080]"
              />
            </div>

            {/* Background Removal */}
            <div className="rounded-xl border border-[#E9E4DC] bg-white p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5 text-[#008080]" />
                  <span className="font-semibold text-[#171717]">Remove Background</span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={removeBg ? "default" : "outline"}
                  className={cn(
                    "h-7 rounded-full text-[11px] px-3",
                    removeBg ? "bg-[#008080] text-white hover:bg-[#006666]" : "bg-white",
                  )}
                  onClick={() => setRemoveBg((v) => !v)}
                >
                  <Eraser className="size-3 mr-1" />
                  {removeBg ? "Removed" : "Remove BG"}
                </Button>
              </div>
              {removeBg && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                    <span>Edge Sensitivity / Tolerance</span>
                    <span>{bgTolerance}</span>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="90"
                    step="2"
                    value={bgTolerance}
                    onChange={(e) => setBgTolerance(parseInt(e.target.value, 10))}
                    className="w-full accent-[#008080]"
                  />
                </div>
              )}
            </div>

            {/* Backdrop Fill */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[#171717]">Backdrop Fill</Label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "transparent", label: "Transparent" },
                    { id: "white", label: "White" },
                    { id: "dark", label: "Dark" },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBgFill(b.id)}
                    className={cn(
                      "h-8 rounded-lg border text-xs font-medium transition-colors cursor-pointer",
                      bgFill === b.id
                        ? "border-[#008080] bg-[#008080]/10 text-[#008080]"
                        : "border-[#E9E4DC] bg-white text-[#555] hover:bg-[#FAF6EE]",
                    )}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!imgEl}
            className="bg-[#008080] text-white hover:bg-[#006666]"
            onClick={handleApply}
          >
            <Check className="size-3.5 mr-1.5" />
            Apply Customized Logo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LogoUploadField({
  label = "Workspace Logo",
  value,
  onChange,
  compact = false,
}: {
  label?: string;
  value: string;
  onChange: (nextUrl: string) => void;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorSrc, setEditorSrc] = useState("");

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Image file must be under 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUri = ev.target?.result as string;
      if (dataUri) {
        setEditorSrc(dataUri);
        setEditorOpen(true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  return (
    <div className={cn("rounded-xl border border-[#E9E4DC] bg-[#FAF8F5] space-y-2.5", compact ? "p-3" : "p-3.5")}>
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold text-[#111111]">{label}</Label>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-[10px] text-red-600 hover:text-red-700 font-medium underline cursor-pointer"
          >
            Reset to Default
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={handleFilePick}
      />

      <div className="flex items-center gap-3">
        <div className="size-12 rounded-xl border border-[#E9E4DC] bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-2xs">
          {value ? (
            <img src={value} alt="Logo" className="size-10 object-contain" />
          ) : (
            <img src={askivoMark} alt="Default Logo" className="size-8 object-contain" />
          )}
        </div>
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
            className="h-8 gap-1.5 rounded-lg border-[#E9E4DC] bg-white text-xs font-medium text-[#111111] hover:bg-[#FAF6EE] shadow-2xs"
          >
            <Upload className="size-3.5 text-[#008080]" />
            <span>Upload &amp; Edit</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!value}
            onClick={() => {
              setEditorSrc(value);
              setEditorOpen(true);
            }}
            className="h-8 gap-1.5 rounded-lg border-[#E9E4DC] bg-white text-xs font-medium text-[#111111] hover:bg-[#FAF6EE] shadow-2xs disabled:opacity-50"
          >
            <Scissors className="size-3.5 text-[#008080]" />
            <span>Crop / Remove BG</span>
          </Button>
        </div>
      </div>

      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Or enter direct image URL"
        className="rounded-lg border-[#E9E4DC] bg-white text-[11px] h-8"
      />

      <LogoCustomizerDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        initialSrc={editorSrc}
        onApply={(nextDataUrl) => {
          onChange(nextDataUrl);
          toast.success("Logo customized and ready!");
        }}
      />
    </div>
  );
}
