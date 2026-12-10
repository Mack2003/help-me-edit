"use client";

import * as React from "react";
import {
  Check,
  Eraser,
  Paintbrush,
  Redo2,
  RotateCcw,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

export interface MaskEditorProps {
  imageUrl: string;
  initialMask: Uint8Array;
  maskWidth: number;
  maskHeight: number;
  onApply: (editedMask: Uint8Array) => Promise<void> | void;
  onClose: () => void;
}

type BrushMode = "keep" | "remove";

const MAX_UNDO_STEPS = 20;

/**
 * Lightweight client-side mask brush editor allowing users to optionally touch up
 * hair strands or tricky foreground boundaries strictly on the alpha channel while
 * leaving Original RGB pixels completely intact.
 */
export function MaskEditor({
  imageUrl,
  initialMask,
  maskWidth,
  maskHeight,
  onApply,
  onClose,
}: MaskEditorProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const srcRgbaRef = React.useRef<Uint8ClampedArray | null>(null);
  const maskRef = React.useRef<Uint8Array>(new Uint8Array(initialMask));
  const historyRef = React.useRef<Uint8Array[]>([new Uint8Array(initialMask)]);
  const historyIndexRef = React.useRef<number>(0);

  const [brushMode, setBrushMode] = React.useState<BrushMode>("keep");
  const [brushSize, setBrushSize] = React.useState<number>(28);
  const [zoom, setZoom] = React.useState<number>(1);
  const [canUndo, setCanUndo] = React.useState<boolean>(false);
  const [canRedo, setCanRedo] = React.useState<boolean>(false);
  const [isApplying, setIsApplying] = React.useState<boolean>(false);

  const isDrawingRef = React.useRef(false);
  const lastPtRef = React.useRef<{ x: number; y: number } | null>(null);

  const renderComposite = React.useCallback(() => {
    const canvas = canvasRef.current;
    const srcRgba = srcRgbaRef.current;
    const mask = maskRef.current;
    if (!canvas || !srcRgba) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const len = maskWidth * maskHeight;
    const out = new Uint8ClampedArray(len * 4);
    for (let i = 0, p = 0; i < len; i++, p += 4) {
      out[p] = srcRgba[p] ?? 0;
      out[p + 1] = srcRgba[p + 1] ?? 0;
      out[p + 2] = srcRgba[p + 2] ?? 0;
      out[p + 3] = mask[i] ?? 0;
    }
    ctx.putImageData(new ImageData(out, maskWidth, maskHeight), 0, 0);
  }, [maskWidth, maskHeight]);

  // Decode original image into memory once without altering RGB
  React.useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const offscreen = document.createElement("canvas");
      offscreen.width = maskWidth;
      offscreen.height = maskHeight;
      const ctx = offscreen.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, maskWidth, maskHeight);
      srcRgbaRef.current = ctx.getImageData(0, 0, maskWidth, maskHeight).data;
      renderComposite();
    };
    img.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [imageUrl, maskWidth, maskHeight, renderComposite]);

  const syncHistoryFlags = () => {
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
  };

  const pushSnapshot = () => {
    const nextHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
    nextHistory.push(new Uint8Array(maskRef.current));
    if (nextHistory.length > MAX_UNDO_STEPS) {
      nextHistory.shift();
    }
    historyRef.current = nextHistory;
    historyIndexRef.current = nextHistory.length - 1;
    syncHistoryFlags();
  };

  const handleUndo = () => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    maskRef.current = new Uint8Array(historyRef.current[historyIndexRef.current]!);
    syncHistoryFlags();
    renderComposite();
  };

  const handleRedo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    maskRef.current = new Uint8Array(historyRef.current[historyIndexRef.current]!);
    syncHistoryFlags();
    renderComposite();
  };

  const handleReset = () => {
    maskRef.current = new Uint8Array(initialMask);
    pushSnapshot();
    renderComposite();
  };

  const paintCircle = (cx: number, cy: number) => {
    const mask = maskRef.current;
    const radius = Math.max(2, Math.round((brushSize * Math.max(maskWidth, maskHeight)) / 800));
    const r2 = radius * radius;
    const targetVal = brushMode === "keep" ? 255 : 0;

    const y0 = Math.max(0, Math.floor(cy - radius));
    const y1 = Math.min(maskHeight - 1, Math.ceil(cy + radius));
    const x0 = Math.max(0, Math.floor(cx - radius));
    const x1 = Math.min(maskWidth - 1, Math.ceil(cx + radius));

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const idx = y * maskWidth + x;
        const distNorm = Math.sqrt(d2) / radius;
        // Soft edge falloff in outer 30% of brush radius
        const strength = distNorm <= 0.7 ? 1 : (1 - distNorm) / 0.3;
        const cur = mask[idx] ?? 0;
        mask[idx] = Math.round(cur * (1 - strength) + targetVal * strength);
      }
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || maskWidth <= 0 || maskHeight <= 0) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const imgAspect = maskWidth / maskHeight;
    const rectAspect = rect.width / rect.height;
    let contentWidth = rect.width;
    let contentHeight = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (Math.abs(imgAspect - rectAspect) > 0.005) {
      if (imgAspect > rectAspect) {
        contentWidth = rect.width;
        contentHeight = rect.width / imgAspect;
        offsetY = (rect.height - contentHeight) / 2;
      } else {
        contentHeight = rect.height;
        contentWidth = rect.height * imgAspect;
        offsetX = (rect.width - contentWidth) / 2;
      }
    }

    return {
      x: Math.max(0, Math.min(maskWidth - 1, ((e.clientX - rect.left - offsetX) / contentWidth) * maskWidth)),
      y: Math.max(0, Math.min(maskHeight - 1, ((e.clientY - rect.top - offsetY) / contentHeight) * maskHeight)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    lastPtRef.current = pt;
    paintCircle(pt.x, pt.y);
    renderComposite();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const pt = getCanvasPoint(e);
    if (!pt) return;
    const prev = lastPtRef.current ?? pt;
    const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    const steps = Math.max(1, Math.ceil(dist / 3));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      paintCircle(prev.x + (pt.x - prev.x) * t, prev.y + (pt.y - prev.y) * t);
    }
    lastPtRef.current = pt;
    renderComposite();
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPtRef.current = null;
    pushSnapshot();
  };

  const handleConfirm = async () => {
    setIsApplying(true);
    try {
      await onApply(new Uint8Array(maskRef.current));
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Manual edge refinement editor"
      className="space-y-4 rounded-2xl border border-border bg-surface p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Refine Cutout Edges (Optional)
          </h3>
          <p className="text-xs text-muted-foreground">
            Paint areas to keep or remove. Original pixels remain untouched.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={onClose} disabled={isApplying}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </Button>
          <Button size="sm" onClick={handleConfirm} disabled={isApplying}>
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {isApplying ? "Applying..." : "Apply Changes"}
          </Button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-elevated p-2.5">
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant={brushMode === "keep" ? "default" : "outline"}
            onClick={() => setBrushMode("keep")}
          >
            <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
            Keep Subject
          </Button>
          <Button
            size="sm"
            variant={brushMode === "remove" ? "default" : "outline"}
            onClick={() => setBrushMode("remove")}
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            Remove BG
          </Button>
        </div>

        <div className="flex min-w-44 items-center gap-2.5">
          <span className="text-xs font-medium text-muted-foreground">Brush</span>
          <Slider
            aria-label="Brush size"
            min={6}
            max={72}
            value={brushSize}
            onValueChange={setBrushSize}
          />
          <span className="w-8 text-right font-mono text-xs tabular-nums text-foreground">
            {brushSize}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setZoom((z) => Math.max(1, Number((z >= 4 ? z / 2 : z - 0.5).toFixed(1))))}
            aria-label="Zoom out"
            disabled={zoom <= 1}
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <span className="px-1.5 font-mono text-xs tabular-nums text-muted-foreground">
            {zoom}x
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setZoom((z) => Math.min(16, Number((z >= 3 ? z * 2 : z + 0.5).toFixed(1))))}
            aria-label="Zoom in"
            disabled={zoom >= 16}
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Undo brush stroke"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Redo brush stroke"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleReset}
            aria-label="Reset mask to AI result"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Scrollable Checkerboard Canvas Viewport */}
      <div className="bg-checkerboard max-h-[520px] overflow-auto rounded-xl border border-border p-2">
        <div
          className="mx-auto flex items-center justify-center"
          style={{
            width: `${zoom * 100}%`,
          }}
        >
          <canvas
            ref={canvasRef}
            width={maskWidth}
            height={maskHeight}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ imageRendering: zoom >= 2 ? "pixelated" : "auto" }}
            className="max-h-[480px] w-full touch-none object-contain cursor-crosshair"
          />
        </div>
      </div>
    </div>
  );
}
