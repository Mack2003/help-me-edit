"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Repeat,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SpriteFrameItem } from "../hooks/useSpriteSheet";

export interface SpriteFrameTrayProps {
  frames: SpriteFrameItem[];
  selectedFrameId: string | null;
  swapSourceIndex: number | null;
  serialSortNotice: string | null;
  onSelectFrame: (id: string) => void;
  onTileSwapAction: (index: number) => void;
  onSwapFrames: (indexA: number, indexB: number) => void;
  onMoveFrame: (index: number, delta: -1 | 1) => void;
  onDuplicateFrame: (index: number) => void;
  onRemoveFrame: (id: string) => void;
  onReverseFrames: () => void;
  onShiftFrames: (delta: -1 | 1) => void;
  onBounceFrames: () => void;
  onSortBySerial: () => void;
  onClearFrames: () => void;
}

export function SpriteFrameTray({
  frames,
  selectedFrameId,
  swapSourceIndex,
  serialSortNotice,
  onSelectFrame,
  onTileSwapAction,
  onSwapFrames,
  onMoveFrame,
  onDuplicateFrame,
  onRemoveFrame,
  onReverseFrames,
  onShiftFrames,
  onBounceFrames,
  onSortBySerial,
  onClearFrames,
}: SpriteFrameTrayProps) {
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);
  const [isCollapsed, setIsCollapsed] = React.useState(false);

  if (frames.length === 0) return null;

  return (
    <section
      className="space-y-3 rounded-2xl border border-border bg-surface p-4"
      aria-label="Sprite frames tray"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">
            <button
              type="button"
              onClick={() => setIsCollapsed((prev) => !prev)}
              aria-expanded={!isCollapsed}
              aria-controls="individual-sprite-frames-panel"
              title={
                isCollapsed
                  ? "Expand individual sprite frames"
                  : "Collapse individual sprite frames"
              }
              className="inline-flex items-center gap-1.5 text-left transition-colors hover:text-primary cursor-pointer"
            >
              {isCollapsed ? (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span>Individual Sprite Frames</span>
            </button>
          </h2>
          <Badge variant="neutral" className="font-mono tabular-nums">
            {frames.length}
          </Badge>
          {isCollapsed ? (
            <span className="text-[11px] text-muted-foreground">
              Collapsed · click heading to expand
            </span>
          ) : null}
          {serialSortNotice ? (
            <Badge variant="success" className="text-[11px]">
              {serialSortNotice}
            </Badge>
          ) : null}
          {swapSourceIndex !== null ? (
            <Badge variant="primary" className="text-[11px]">
              Click any target frame to swap with #{swapSourceIndex + 1}
            </Badge>
          ) : null}
        </div>

        {/* Batch frame sequence actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSortBySerial}
            disabled={frames.length < 2}
            title="Sort sprites numerically by filename serial"
          >
            <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sort Serial</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onShiftFrames(-1)}>
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Shift</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => onShiftFrames(1)}>
            <span>Shift</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onReverseFrames}
            disabled={frames.length < 2}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reverse</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onBounceFrames}
            disabled={frames.length < 2}
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Bounce</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClearFrames}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </Button>
        </div>
      </div>

      {/* Collapsible Responsive Frame Tiles Grid with Drag & Swap */}
      {!isCollapsed ? (
        <div
          id="individual-sprite-frames-panel"
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-5"
        >
        {frames.map((frame, index) => {
          const isSelected = frame.id === selectedFrameId;
          const isSwapSource = swapSourceIndex === index;
          return (
            <div
              key={frame.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) {
                  onSwapFrames(dragIndex, index);
                }
                setDragIndex(null);
              }}
              onDragEnd={() => setDragIndex(null)}
              onClick={() => {
                if (swapSourceIndex !== null && swapSourceIndex !== index) {
                  onSwapFrames(swapSourceIndex, index);
                } else {
                  onSelectFrame(frame.id);
                }
              }}
              className={`group relative overflow-hidden rounded-xl border transition-colors cursor-pointer ${
                isSwapSource
                  ? "border-amber-400 ring-2 ring-amber-400/40 bg-amber-950/20"
                  : isSelected
                  ? "border-primary bg-primary/5"
                  : "border-border bg-surface-elevated/40 hover:border-primary/50"
              }`}
            >
              <div className="aspect-square w-full overflow-hidden bg-[radial-gradient(#26262a_1px,transparent_1px)] [background-size:10px_10px] p-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={frame.objectUrl}
                  alt={`Sprite ${index + 1}: ${frame.name}`}
                  className="h-full w-full object-contain"
                />
              </div>

              <span className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                #{index + 1}
              </span>
              {frame.groupName ? (
                <span className="absolute left-1.5 bottom-[72px] max-w-[78%] truncate rounded bg-teal-950/85 px-1.5 py-0.5 font-mono text-[9px] font-medium text-teal-200 border border-teal-400/35">
                  {frame.groupName}
                </span>
              ) : null}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveFrame(frame.id);
                }}
                aria-label={`Remove ${frame.name}`}
                className="absolute right-1.5 top-1.5 rounded-full bg-black/75 p-1 text-white/80 hover:bg-black hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>

              <div className="border-t border-border/70 bg-surface/95 px-2 py-1.5">
                <p className="truncate font-mono text-[10px] text-foreground">{frame.name}</p>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {frame.width}×{frame.height}
                </p>

                <div className="mt-1 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveFrame(index, -1);
                    }}
                    disabled={index === 0}
                    aria-label={`Move frame ${index + 1} left`}
                    className="rounded border border-border px-1 py-0.5 text-[10px] text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onTileSwapAction(index);
                    }}
                    aria-label={`Swap frame ${index + 1}`}
                    title={
                      isSwapSource
                        ? "Cancel swap"
                        : swapSourceIndex !== null
                        ? `Swap with #${swapSourceIndex + 1}`
                        : "Pick to swap with another image"
                    }
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                      isSwapSource
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-border text-primary hover:bg-primary/10"
                    }`}
                  >
                    <ArrowLeftRight className="inline h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateFrame(index);
                    }}
                    aria-label={`Duplicate frame ${index + 1}`}
                    className="rounded border border-border px-1 py-0.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMoveFrame(index, 1);
                    }}
                    disabled={index === frames.length - 1}
                    aria-label={`Move frame ${index + 1} right`}
                    className="rounded border border-border px-1 py-0.5 text-[10px] text-muted-foreground hover:text-foreground disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
        </div>
      ) : null}
    </section>
  );
}
