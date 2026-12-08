"use client";

import * as React from "react";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatFileSizeKbMb } from "@/lib/utilities/format";
import type { ExtractedFrameItem } from "../types";

export interface ExtractedFramesGalleryProps {
  frames: ExtractedFrameItem[];
  isExportingZip: boolean;
  onDownloadFrame: (item: ExtractedFrameItem) => void;
  onRemoveFrame: (id: string) => void;
  onClearFrames: () => void;
  onDownloadAllZip: () => void;
}

export function ExtractedFramesGallery({
  frames,
  isExportingZip,
  onDownloadFrame,
  onRemoveFrame,
  onClearFrames,
  onDownloadAllZip,
}: ExtractedFramesGalleryProps) {
  const [open, setOpen] = React.useState(true);

  if (frames.length === 0) return null;

  const totalBytes = frames.reduce((sum, f) => sum + f.sizeBytes, 0);
  const firstFrame = frames[0];

  return (
    <section
      className="overflow-hidden rounded-2xl border border-border bg-surface"
      aria-label="Extracted frames gallery"
    >
      {/* Collapsible header + batch export controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-2 text-left cursor-pointer"
        >
          {open ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          )}
          <h2 className="text-sm font-semibold text-foreground">Extracted Frames</h2>
          <Badge variant="success" className="font-mono tabular-nums">
            {frames.length}
          </Badge>
          {firstFrame ? (
            <Badge variant="neutral" className="font-mono text-[11px] uppercase">
              {firstFrame.format} • {firstFrame.width}×{firstFrame.height}
            </Badge>
          ) : null}
          <span className="font-mono text-xs text-muted-foreground">
            {formatFileSizeKbMb(totalBytes)}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-muted-foreground">
            Total ZIP size:{" "}
            <strong className="text-foreground">{formatFileSizeKbMb(totalBytes)}</strong>
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onClearFrames}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={isExportingZip}
            onClick={onDownloadAllZip}
          >
            {isExportingZip ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Download ZIP ({frames.length})</span>
          </Button>
        </div>
      </div>

      {/* Responsive Frame Results Grid with Dark Bottom Gradient Overlay */}
      {open ? (
        <div className="grid grid-cols-2 gap-3 border-t border-border p-4 sm:grid-cols-3 lg:grid-cols-4">
          {frames.map((frame) => (
            <div
              key={frame.id}
              className="group relative overflow-hidden rounded-xl border border-border bg-black/70"
            >
              <div className="aspect-square w-full overflow-hidden bg-[radial-gradient(#26262a_1px,transparent_1px)] [background-size:12px_12px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={frame.objectUrl}
                  alt={`Extracted frame ${frame.index} at ${frame.timestampSec.toFixed(2)}s`}
                  className="h-full w-full object-contain"
                />
              </div>

              {/* Top-right quick remove button */}
              <button
                type="button"
                onClick={() => onRemoveFrame(frame.id)}
                aria-label={`Remove ${frame.filename}`}
                className="absolute right-2 top-2 rounded-full border border-white/20 bg-black/75 p-1 text-white/80 opacity-85 transition-opacity hover:bg-black hover:text-white group-hover:opacity-100 cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>

              {/* High-contrast bottom gradient scrim */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent p-2.5 pt-8">
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[11px] font-semibold text-white">
                      #{String(frame.index).padStart(2, "0")} • {frame.timestampSec.toFixed(2)}s
                    </p>
                    <p className="truncate font-mono text-[10px] text-white/75">
                      {frame.width}×{frame.height} • {formatFileSizeKbMb(frame.sizeBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDownloadFrame(frame)}
                    aria-label={`Download ${frame.filename}`}
                    className="pointer-events-auto shrink-0 rounded-md border border-white/20 bg-white/10 p-1.5 text-white transition-colors hover:bg-primary hover:text-primary-foreground cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
