"use client";

import * as React from "react";
import { MoveHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export interface ImageComparisonSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
  alt: string;
}

export function ImageComparisonSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = "Original",
  afterLabel = "Processed",
  alt,
}: ImageComparisonSliderProps) {
  const [position, setPosition] = React.useState(50);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(0, Math.min(100, Math.round(pct))));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    updateFromClientX(e.clientX);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPosition((p) => Math.max(0, p - 5));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPosition((p) => Math.min(100, p + 5));
    }
  };

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        role="slider"
        tabIndex={0}
        aria-label="Before and after comparison position"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={position}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onKeyDown={handleKeyDown}
        className="bg-checkerboard relative aspect-[4/3] w-full cursor-ew-resize select-none overflow-hidden rounded-2xl border border-border"
      >
        {/* Processed (After) full layer */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={afterUrl}
          alt={`${alt} (${afterLabel})`}
          className="absolute inset-0 h-full w-full object-contain pointer-events-none"
        />

        {/* Original (Before) clipped layer */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={beforeUrl}
            alt={`${alt} (${beforeLabel})`}
            className="h-full w-full object-contain pointer-events-none"
          />
        </div>

        {/* Divider line + handle */}
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary shadow-sm"
          style={{ left: `${position}%` }}
        >
          <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface text-primary shadow-sm">
            <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
          </div>
        </div>

        <div className="pointer-events-none absolute top-3 left-3">
          <Badge variant="neutral" className="bg-surface/90 backdrop-blur-xs">
            {beforeLabel}
          </Badge>
        </div>
        <div className="pointer-events-none absolute top-3 right-3">
          <Badge variant="primary" className="bg-surface/90 backdrop-blur-xs">
            {afterLabel}
          </Badge>
        </div>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        Drag slider or use Left/Right arrow keys to inspect output quality & transparency
      </p>
    </div>
  );
}
