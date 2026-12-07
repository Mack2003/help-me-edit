"use client";

import * as React from "react";
import {
  Check,
  Eraser,
  Layers,
  MousePointerClick,
  Paintbrush,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { findObjectCandidateAtPoint } from "@/features/videos/background-removal/engine/foregroundDetector";
import {
  renderBgPreviewImage,
  resolveEffectiveRemovalMethod,
} from "@/features/videos/background-removal/engine/videoFrameProcessor";
import type {
  VideoBgRemovalControls,
  VideoPreviewMode,
  VideoSceneAnalysis,
} from "@/features/videos/background-removal/types/videoBg";
import type { VideoBgStyle } from "@/features/videos/types";

export interface VideoBgMaskStudioProps {
  analysis: VideoSceneAnalysis | null;
  isAnalyzing: boolean;
  controls: VideoBgRemovalControls;
  bgStyle: VideoBgStyle;
  bgColor: string;
  preferWebGpu: boolean;
  onUpdateControls: (patch: Partial<VideoBgRemovalControls>) => void;
}

type InteractiveTool = "select-object" | "keep-brush" | "erase-brush";

export function VideoBgMaskStudio({
  analysis,
  isAnalyzing,
  controls,
  bgStyle,
  bgColor,
  preferWebGpu,
  onUpdateControls,
}: VideoBgMaskStudioProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const strokeRef = React.useRef<{ keep: Uint8Array; erase: Uint8Array } | null>(null);
  const isDrawingRef = React.useRef(false);

  const [previewMode, setPreviewMode] = React.useState<VideoPreviewMode>("processed");
  const [tool, setTool] = React.useState<InteractiveTool>("select-object");
  const [brushSize, setBrushSize] = React.useState<number>(20);
  const [renderError, setRenderError] = React.useState<string | null>(null);

  const pw = analysis?.foreground.previewWidth ?? 0;
  const ph = analysis?.foreground.previewHeight ?? 0;

  // Render live frame preview whenever controls, preview mode, or analysis change
  React.useEffect(() => {
    let active = true;
    if (!analysis || !pw || !ph) return;

    renderBgPreviewImage(
      analysis.previewRgba,
      pw,
      ph,
      analysis.background,
      controls,
      previewMode,
      bgStyle,
      bgColor,
      preferWebGpu,
      analysis.foreground.previewMask
    )
      .then(({ rgba }) => {
        if (!active) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), pw, ph), 0, 0);
        setRenderError(null);
      })
      .catch((err) => {
        if (!active) return;
        setRenderError(err instanceof Error ? err.message : "Preview render failed.");
      });

    return () => {
      active = false;
    };
  }, [analysis, pw, ph, controls, previewMode, bgStyle, bgColor, preferWebGpu]);

  const paintBrushAt = (nx: number, ny: number) => {
    if (!pw || !ph) return;
    if (!strokeRef.current || strokeRef.current.keep.length !== pw * ph) {
      strokeRef.current = {
        keep:
          controls.manualKeepMask && controls.manualKeepMask.length === pw * ph
            ? new Uint8Array(controls.manualKeepMask)
            : new Uint8Array(pw * ph),
        erase:
          controls.manualEraseMask && controls.manualEraseMask.length === pw * ph
            ? new Uint8Array(controls.manualEraseMask)
            : new Uint8Array(pw * ph),
      };
    }
    const keepBuf = strokeRef.current.keep;
    const eraseBuf = strokeRef.current.erase;

    const cx = nx * pw;
    const cy = ny * ph;
    const rad = Math.max(3, Math.round((brushSize * Math.max(pw, ph)) / 420));
    const r2 = rad * rad;

    for (let y = Math.max(0, Math.floor(cy - rad)); y <= Math.min(ph - 1, Math.ceil(cy + rad)); y++) {
      for (let x = Math.max(0, Math.floor(cx - rad)); x <= Math.min(pw - 1, Math.ceil(cx + rad)); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r2) continue;
        const idx = y * pw + x;
        if (tool === "keep-brush") {
          keepBuf[idx] = 255;
          eraseBuf[idx] = 0;
        } else if (tool === "erase-brush") {
          eraseBuf[idx] = 255;
          keepBuf[idx] = 0;
        }
      }
    }
  };

  const commitBrushes = () => {
    if (!pw || !ph || !strokeRef.current) return;
    onUpdateControls({
      manualKeepMask: new Uint8Array(strokeRef.current.keep),
      manualEraseMask: new Uint8Array(strokeRef.current.erase),
      manualMaskWidth: pw,
      manualMaskHeight: ph,
    });
  };

  const getNormalizedCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      nx: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      ny: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!analysis) return;
    const pt = getNormalizedCoords(e);
    if (!pt) return;

    if (tool === "select-object") {
      const hit = findObjectCandidateAtPoint(
        analysis.foreground.candidates,
        pw,
        ph,
        pt.nx,
        pt.ny
      );
      if (hit) {
        const curSelected =
          controls.selectedObjectIds && controls.selectedObjectIds.length > 0
            ? controls.selectedObjectIds
            : analysis.foreground.candidates.map((c) => c.id);
        const alreadySelected = curSelected.includes(hit.id);
        const nextIds = alreadySelected
          ? curSelected.filter((id) => id !== hit.id)
          : [...curSelected, hit.id];
        onUpdateControls({
          selectedObjectIds: nextIds.length > 0 ? nextIds : [hit.id],
        });
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    strokeRef.current = null;
    paintBrushAt(pt.nx, pt.ny);
    commitBrushes();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || tool === "select-object") return;
    const pt = getNormalizedCoords(e);
    if (!pt) return;
    paintBrushAt(pt.nx, pt.ny);
    commitBrushes();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    strokeRef.current = null;
  };

  const handleResetMask = () => {
    strokeRef.current = null;
    onUpdateControls({
      selectedObjectIds: undefined,
      manualKeepMask: undefined,
      manualEraseMask: undefined,
      manualMaskWidth: undefined,
      manualMaskHeight: undefined,
    });
  };

  if (isAnalyzing && !analysis) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-4 text-xs text-muted-foreground">
        Analyzing representative video frames for background type, lighting, and foreground subjects...
      </div>
    );
  }

  if (!analysis) return null;

  const activeMethod = resolveEffectiveRemovalMethod(controls, analysis.background);
  const selectedIds =
    controls.selectedObjectIds && controls.selectedObjectIds.length > 0
      ? controls.selectedObjectIds
      : analysis.foreground.selectedObjectIds;

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
      {/* Step 2 — Scene & Background Analysis Summary */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="text-sm font-semibold text-foreground">
              Scene Analysis &amp; Foreground Selection
            </span>
            <Badge variant="primary">
              Backdrop: {analysis.background.backgroundType.replace("-", " ").toUpperCase()}
            </Badge>
            <Badge variant="neutral">
              <span
                className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full border border-border"
                style={{ backgroundColor: analysis.background.dominantHex }}
                aria-hidden="true"
              />
              {analysis.background.dominantHex}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">{analysis.background.reasoning}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={activeMethod === "chroma-key" ? "success" : "primary"}>
            Active: {activeMethod === "chroma-key" ? "Chroma Key (FG-Protected)" : "AI Segmentation"}
          </Badge>
          <Badge variant="neutral">
            Confidence: {Math.round(analysis.foreground.confidence * 100)}%
          </Badge>
        </div>
      </div>

      {/* Multi-object selection pills (Test 7) */}
      {analysis.foreground.candidates.length > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-medium text-muted-foreground">
            Detected objects ({analysis.foreground.candidates.length}):
          </span>
          {analysis.foreground.candidates.map((cand) => {
            const isSel = selectedIds.includes(cand.id);
            return (
              <button
                key={cand.id}
                type="button"
                onClick={() => {
                  const next = isSel
                    ? selectedIds.filter((id) => id !== cand.id)
                    : [...selectedIds, cand.id];
                  onUpdateControls({
                    selectedObjectIds: next.length > 0 ? next : [cand.id],
                  });
                }}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs cursor-pointer transition-colors ${
                  isSel
                    ? "border-primary bg-primary/10 font-medium text-primary"
                    : "border-border bg-surface-elevated text-muted-foreground hover:text-foreground"
                }`}
              >
                {isSel ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
                <span>
                  {cand.label} ({Math.round(cand.areaRatio * 100)}%)
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Preview Mode & Interactive Selection Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated p-2">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: "processed", label: "Processed" },
              { id: "original", label: "Original" },
              { id: "mask", label: "Foreground Mask" },
            ] as Array<{ id: VideoPreviewMode; label: string }>
          ).map((m) => (
            <Button
              key={m.id}
              size="sm"
              variant={previewMode === m.id ? "default" : "outline"}
              onClick={() => setPreviewMode(m.id)}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              {m.label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant={tool === "select-object" ? "default" : "outline"}
            onClick={() => setTool("select-object")}
          >
            <MousePointerClick className="h-3.5 w-3.5" aria-hidden="true" />
            Select Object
          </Button>
          <Button
            size="sm"
            variant={tool === "keep-brush" ? "default" : "outline"}
            onClick={() => setTool("keep-brush")}
          >
            <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
            Add Keep
          </Button>
          <Button
            size="sm"
            variant={tool === "erase-brush" ? "default" : "outline"}
            onClick={() => setTool("erase-brush")}
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            Remove
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleResetMask}
            aria-label="Reset foreground selection"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </Button>
        </div>
      </div>

      {tool !== "select-object" ? (
        <div className="flex items-center gap-3 px-1">
          <span className="text-xs font-medium text-muted-foreground">Brush Size</span>
          <Slider
            aria-label="Selection brush size"
            min={6}
            max={48}
            value={brushSize}
            onValueChange={setBrushSize}
          />
          <span className="w-8 text-right font-mono text-xs tabular-nums text-foreground">
            {brushSize}
          </span>
        </div>
      ) : null}

      {/* Checkerboard-backed Live Preview Canvas */}
      <div className="bg-checkerboard relative overflow-hidden rounded-xl border border-border">
        <canvas
          ref={canvasRef}
          width={pw}
          height={ph}
          aria-label="Foreground mask live preview"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`mx-auto block max-h-72 w-full object-contain touch-none ${
            tool === "select-object" ? "cursor-pointer" : "cursor-crosshair"
          }`}
        />
      </div>

      {renderError ? (
        <p className="text-xs text-destructive">{renderError}</p>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          Foreground ownership is detected before any color removal—interior object details matching
          backdrop hues remain protected.
        </p>
      )}
    </div>
  );
}
