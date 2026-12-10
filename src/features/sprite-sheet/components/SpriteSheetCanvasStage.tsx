"use client";

import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Grid,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  renderSpriteSheetToCanvas,
  type ComputedSpriteSheetLayout,
  type SpriteAnimationRange,
  type SpriteSheetConfig,
} from "@/lib/media/spriteSheet";
import type { SpriteFrameItem } from "../hooks/useSpriteSheet";

export interface SpriteSheetCanvasStageProps {
  frames: SpriteFrameItem[];
  layout: ComputedSpriteSheetLayout;
  config: SpriteSheetConfig;
  selectedFrameId: string | null;
  swapSourceIndex: number | null;
  activeAnimation?: SpriteAnimationRange | null;
  refiningFrameId?: string | null;
  isBusy?: boolean;
  onTileSwapAction: (index: number) => void;
  onSelectFrame: (id: string) => void;
  onRefineFrame?: (id: string) => void;
  onRetryFrame?: (id: string) => void;
}

export function SpriteSheetCanvasStage({
  frames,
  layout,
  config,
  selectedFrameId,
  swapSourceIndex,
  activeAnimation = null,
  refiningFrameId = null,
  isBusy = false,
  onTileSwapAction,
  onSelectFrame,
  onRefineFrame,
  onRetryFrame,
}: SpriteSheetCanvasStageProps) {
  const sheetCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const animCanvasRef = React.useRef<HTMLCanvasElement | null>(null);

  const [showBorders, setShowBorders] = React.useState(true);
  const [showCoords, setShowCoords] = React.useState(false);
  const [backdrop, setBackdrop] = React.useState<"checker" | "dark" | "light">("checker");
  const [zoom, setZoom] = React.useState<"fit" | "1x" | "2x">("fit");

  const [isPlaying, setIsPlaying] = React.useState(true);
  const [fps, setFps] = React.useState(8);
  const [animIndex, setAnimIndex] = React.useState(0);

  // Paint live Sprite Sheet canvas preview cleanly whenever layout, frames, or overlay flags change
  React.useEffect(() => {
    const target = sheetCanvasRef.current;
    if (!target || frames.length === 0) return;

    const rendered = renderSpriteSheetToCanvas(frames, layout, {
      pixelated: config.pixelated,
      backgroundHex: config.backgroundHex,
      outputFormat: "png",
    });

    target.width = layout.sheetWidth;
    target.height = layout.sheetHeight;
    const ctx = target.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, target.width, target.height);
    ctx.imageSmoothingEnabled = !config.pixelated;
    ctx.drawImage(rendered, 0, 0);

    for (const p of layout.placements) {
      const isSelected = p.frameId === selectedFrameId;
      const isSwapOrigin = swapSourceIndex === p.index;

      if (showBorders || isSelected || isSwapOrigin) {
        ctx.save();
        ctx.strokeStyle = isSwapOrigin
          ? "#f59e0b"
          : isSelected
          ? "#14b8a6"
          : "rgba(148, 163, 184, 0.55)";
        ctx.lineWidth = isSwapOrigin || isSelected ? 2 : 1;
        ctx.strokeRect(
          p.cellX + 0.5,
          p.cellY + 0.5,
          Math.max(1, p.cellWidth - 1),
          Math.max(1, p.cellHeight - 1)
        );
        ctx.restore();
      }

      if (showCoords) {
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.72)";
        ctx.fillRect(p.cellX + 2, p.cellY + 2, 42, 16);
        ctx.fillStyle = "#ffffff";
        ctx.font = "10px monospace";
        ctx.fillText(`#${p.index + 1}(${p.row},${p.col})`, p.cellX + 5, p.cellY + 13);
        ctx.restore();
      }
    }
  }, [frames, layout, config.pixelated, config.backgroundHex, showBorders, showCoords, selectedFrameId, swapSourceIndex]);

  const rangeStart = activeAnimation
    ? Math.max(0, Math.min(Math.max(0, frames.length - 1), activeAnimation.startFrame))
    : 0;
  const rangeEnd = activeAnimation
    ? Math.max(rangeStart, Math.min(Math.max(0, frames.length - 1), activeAnimation.endFrame))
    : Math.max(0, frames.length - 1);
  const rangeLen = frames.length > 0 ? Math.max(1, rangeEnd - rangeStart + 1) : 1;
  const effectiveFps = activeAnimation?.fps ?? fps;

  // Animation loop interval synced cleanly without mutating state synchronously
  React.useEffect(() => {
    if (!isPlaying || rangeLen <= 1) return;
    const intervalMs = Math.max(16, Math.round(1000 / Math.max(1, effectiveFps)));
    const timer = window.setInterval(() => {
      setAnimIndex((prev) => (prev + 1) % rangeLen);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, effectiveFps, rangeLen]);

  const safeAnimIndex =
    frames.length > 0 ? rangeStart + (animIndex % rangeLen) : 0;

  React.useEffect(() => {
    const canvas = animCanvasRef.current;
    if (!canvas || frames.length === 0) return;
    const frame = frames[safeAnimIndex];
    const placement = layout.placements[safeAnimIndex];
    if (!frame) return;

    canvas.width = Math.max(64, layout.cellWidth);
    canvas.height = Math.max(64, layout.cellHeight);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = !config.pixelated;

    const srcX = placement?.srcX ?? 0;
    const srcY = placement?.srcY ?? 0;
    const srcW = placement?.srcWidth ?? frame.width;
    const srcH = placement?.srcHeight ?? frame.height;
    const drawW = placement?.drawWidth ?? frame.width;
    const drawH = placement?.drawHeight ?? frame.height;
    const dx = Math.round((canvas.width - drawW) / 2);
    const dy = Math.round((canvas.height - drawH) / 2);
    ctx.drawImage(frame.canvas, srcX, srcY, srcW, srcH, dx, dy, drawW, drawH);
  }, [frames, layout, safeAnimIndex, config.pixelated]);

  if (frames.length === 0) return null;

  const selectedIndex = frames.findIndex((f) => f.id === selectedFrameId);
  const selectedFrame = selectedIndex >= 0 ? frames[selectedIndex] : frames[0];

  const stageBgClass =
    backdrop === "dark"
      ? "bg-zinc-950"
      : backdrop === "light"
      ? "bg-white"
      : "bg-[radial-gradient(#2c2d33_1px,transparent_1px)] [background-size:14px_14px] bg-zinc-900";

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const el = sheetCanvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * layout.sheetWidth;
    const y = ((e.clientY - rect.top) / rect.height) * layout.sheetHeight;

    const hit = layout.placements.find(
      (p) =>
        x >= p.cellX &&
        x <= p.cellX + p.cellWidth &&
        y >= p.cellY &&
        y <= p.cellY + p.cellHeight
    );
    if (!hit) return;

    if (swapSourceIndex !== null) {
      onTileSwapAction(hit.index);
    } else {
      onSelectFrame(hit.frameId);
    }
  };

  return (
    <div className="space-y-4">
      {/* Main Sheet Preview Canvas */}
      <section
        className="space-y-3 rounded-2xl border border-border bg-surface p-4"
        aria-label="Sprite sheet canvas preview"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Live Sprite Sheet</h2>
            <Badge variant="success" className="font-mono">
              {layout.sheetWidth}×{layout.sheetHeight} px
            </Badge>
            <Badge variant="neutral" className="font-mono text-[11px]">
              {layout.columns} cols × {layout.rows} rows • {layout.cellWidth}×{layout.cellHeight} tile
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={showBorders ? "default" : "outline"}
              onClick={() => setShowBorders((v) => !v)}
            >
              <Grid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Borders</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={showCoords ? "default" : "outline"}
              onClick={() => setShowCoords((v) => !v)}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Coords</span>
            </Button>

            {(["checker", "dark", "light"] as const).map((bg) => (
              <button
                key={bg}
                type="button"
                onClick={() => setBackdrop(bg)}
                className={`rounded-md border px-2 py-1 text-[11px] capitalize cursor-pointer ${
                  backdrop === bg
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border text-muted-foreground"
                }`}
              >
                {bg}
              </button>
            ))}

            {(["fit", "1x", "2x"] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                className={`rounded-md border px-2 py-1 font-mono text-[11px] cursor-pointer ${
                  zoom === z
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border text-muted-foreground"
                }`}
              >
                {z}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`group relative flex max-h-[440px] items-center justify-center overflow-auto rounded-xl border border-border p-4 ${stageBgClass}`}
        >
          <canvas
            ref={sheetCanvasRef}
            onClick={handleCanvasClick}
            title="Click a sprite tile (or pick Swap on two tiles to swap directly)"
            style={{
              imageRendering: config.pixelated ? "pixelated" : "auto",
              width:
                zoom === "fit"
                  ? "auto"
                  : `${layout.sheetWidth * (zoom === "2x" ? 2 : 1)}px`,
              maxWidth: zoom === "fit" ? "100%" : "none",
              maxHeight: zoom === "fit" ? "390px" : "none",
            }}
            className="cursor-pointer rounded border border-white/10"
          />

          {selectedFrame && (onRefineFrame || onRetryFrame) ? (
            <div
              role="group"
              aria-label="Selected sprite tile overlay actions"
              className="absolute right-3 bottom-3 z-10 flex w-28 flex-col gap-1.5 rounded-xl border border-white/20 bg-black/80 p-1.5 backdrop-blur-md shadow-lg opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100"
            >
              <span className="text-center font-mono text-[10px] font-semibold text-white/85">
                Tile #{Math.max(1, selectedIndex + 1)}
              </span>
              {onRefineFrame ? (
                <button
                  type="button"
                  onClick={() => onRefineFrame(selectedFrame.id)}
                  disabled={isBusy || Boolean(refiningFrameId)}
                  aria-label={`Refine sprite tile ${Math.max(1, selectedIndex + 1)}`}
                  title={`Open brush refiner from edited tile #${Math.max(1, selectedIndex + 1)}`}
                  className="inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg border border-teal-400/50 bg-teal-950/90 px-2 text-xs font-semibold text-teal-100 transition-colors hover:bg-primary hover:text-primary-foreground cursor-pointer disabled:opacity-60"
                >
                  {refiningFrameId === selectedFrame.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{refiningFrameId === selectedFrame.id ? "Refining..." : "Refine"}</span>
                </button>
              ) : null}
              {onRetryFrame ? (
                <button
                  type="button"
                  onClick={() => onRetryFrame(selectedFrame.id)}
                  disabled={isBusy || Boolean(refiningFrameId)}
                  aria-label={`Retry sprite tile ${Math.max(1, selectedIndex + 1)}`}
                  title={`Recreate tile #${Math.max(1, selectedIndex + 1)} from original source`}
                  className="inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg border border-white/25 bg-black/75 px-2 text-xs font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      {/* Animation Loop Previewer */}
      <section
        className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
        aria-label="Animation playback preview"
      >
        <div className="flex items-center gap-4">
          <div
            className={`flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border p-1.5 ${stageBgClass}`}
          >
            <canvas
              ref={animCanvasRef}
              style={{ imageRendering: config.pixelated ? "pixelated" : "auto" }}
              className="max-h-full max-w-full object-contain"
            />
          </div>

          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              Animation Loop Preview
              {activeAnimation ? (
                <span className="ml-2 font-mono text-xs text-primary">
                  ({activeAnimation.name})
                </span>
              ) : null}
            </p>
            <p className="font-mono text-xs text-muted-foreground">
              Frame #{safeAnimIndex + 1} / {frames.length} • {effectiveFps} fps
            </p>
            <div className="flex items-center gap-1.5 pt-1">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setIsPlaying((p) => !p)}
              >
                {isPlaying ? (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isPlaying ? "Pause" : "Play"}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setIsPlaying(false);
                  setAnimIndex((p) => (p - 1 + rangeLen) % rangeLen);
                }}
                aria-label="Previous animation frame"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setIsPlaying(false);
                  setAnimIndex((p) => (p + 1) % rangeLen);
                }}
                aria-label="Next animation frame"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>

        <div className="w-full space-y-1.5 sm:max-w-[210px]">
          <div className="flex justify-between text-xs">
            <span className="text-muted-foreground">Preview Speed</span>
            <span className="font-mono text-primary">{fps} fps</span>
          </div>
          <Slider
            min={1}
            max={60}
            step={1}
            value={fps}
            onValueChange={setFps}
            aria-label="Animation preview FPS"
          />
        </div>
      </section>
    </div>
  );
}
