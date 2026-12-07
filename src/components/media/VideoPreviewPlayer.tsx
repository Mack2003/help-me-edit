"use client";

import { Badge } from "@/components/ui/badge";
import { formatBytes, formatDuration, formatSizeDelta } from "@/lib/utilities/format";

export interface VideoPreviewPlayerProps {
  title: string;
  sourceUrl?: string;
  outputUrl?: string;
  outputName?: string;
  sourceBytes: number;
  outputBytes?: number;
  width?: number;
  height?: number;
  durationSec?: number;
  engineLabel?: "mediabunny-webcodecs" | "ffmpeg-wasm";
}

export function VideoPreviewPlayer({
  title,
  sourceUrl,
  outputUrl,
  outputName,
  sourceBytes,
  outputBytes,
  width,
  height,
  durationSec,
  engineLabel,
}: VideoPreviewPlayerProps) {
  const delta =
    typeof outputBytes === "number" && sourceBytes > 0
      ? formatSizeDelta(sourceBytes, outputBytes)
      : null;

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
            <span>{formatBytes(sourceBytes)}</span>
            {width && height ? <span>• {width}×{height}</span> : null}
            {typeof durationSec === "number" && durationSec > 0 ? (
              <span>• {formatDuration(durationSec)}</span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {engineLabel ? (
            <Badge variant="neutral">
              {engineLabel === "mediabunny-webcodecs" ? "WebCodecs + Mediabunny" : "FFmpeg Fallback"}
            </Badge>
          ) : null}
          {delta && typeof outputBytes === "number" ? (
            <Badge variant={delta.percentChange <= 0 ? "success" : "neutral"}>
              <span className="font-mono tabular-nums">
                {formatBytes(outputBytes)} ({delta.label})
              </span>
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {sourceUrl ? (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Original Video</p>
            <div className="overflow-hidden rounded-xl border border-border bg-black">
              <video
                controls
                src={sourceUrl}
                preload="metadata"
                className="aspect-video w-full object-contain"
              />
            </div>
          </div>
        ) : null}

        {outputUrl ? (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-primary">
              Processed Output {outputName ? `(${outputName})` : ""}
            </p>
            <div className="bg-checkerboard overflow-hidden rounded-xl border border-border">
              <video
                controls
                src={outputUrl}
                preload="metadata"
                className="aspect-video w-full object-contain"
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
