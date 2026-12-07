"use client";

import * as React from "react";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Move,
  Pause,
  Play,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  ComputedFrameGeometry,
  FrameTransformConfig,
} from "@/lib/media/frameTransform";
import { formatBytes, formatDuration } from "@/lib/utilities/format";

export interface VideoCropSourceMeta {
  sanitizedName: string;
  sizeBytes: number;
  width: number;
  height: number;
  durationSec: number;
  estimatedFps: number | null;
  canDecodeWebCodecs: boolean;
  previewUrl: string;
}

export interface VideoCropPreviewProps {
  videoMeta: VideoCropSourceMeta;
  transform: FrameTransformConfig;
  targetGeometry: ComputedFrameGeometry | null;
  currentTimestampSec: number;
  disabled: boolean;
  trimRange?: {
    startSec: number;
    endSec: number;
    onChangeRange: (startSec: number, endSec: number) => void;
  };
  onSeekTimestamp: (sec: number) => void;
  onUpdateTransform: (patch: Partial<FrameTransformConfig>) => void;
  onGrabCurrentFrame?: () => void;
  onResetWorkspace: () => void;
}

/**
 * Shared interactive video stage with timeline transport, +/-1 frame stepping,
 * and a pointer-draggable aspect-ratio crop frame overlay.
 */
export function VideoCropPreview({
  videoMeta,
  transform,
  targetGeometry,
  currentTimestampSec,
  disabled,
  trimRange,
  onSeekTimestamp,
  onUpdateTransform,
  onGrabCurrentFrame,
  onResetWorkspace,
}: VideoCropPreviewProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [isDraggingCrop, setIsDraggingCrop] = React.useState(false);

  const stepSec = 1 / Math.max(1, videoMeta.estimatedFps ?? 30);

  const seekTo = React.useCallback(
    (nextSec: number) => {
      const clamped = Math.max(0, Math.min(videoMeta.durationSec || 0, nextSec));
      const el = videoRef.current;
      if (el && Math.abs(el.currentTime - clamped) > 0.01) {
        el.currentTime = clamped;
      }
      onSeekTimestamp(Number(clamped.toFixed(3)));
    },
    [videoMeta.durationSec, onSeekTimestamp]
  );

  const togglePlayback = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  };

  const cropRectPct = React.useMemo(() => {
    if (
      !targetGeometry ||
      transform.preset === "original" ||
      transform.fitMode !== "crop" ||
      videoMeta.width <= 0 ||
      videoMeta.height <= 0
    ) {
      return null;
    }
    return {
      leftPct: (targetGeometry.srcX / videoMeta.width) * 100,
      topPct: (targetGeometry.srcY / videoMeta.height) * 100,
      widthPct: (targetGeometry.srcWidth / videoMeta.width) * 100,
      heightPct: (targetGeometry.srcHeight / videoMeta.height) * 100,
    };
  }, [targetGeometry, transform.preset, transform.fitMode, videoMeta.width, videoMeta.height]);

  const updateFocusFromPointer = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    onUpdateTransform({
      focusX: Number(nx.toFixed(3)),
      focusY: Number(ny.toFixed(3)),
    });
  };

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {videoMeta.sanitizedName}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-muted-foreground">
            <span>{formatBytes(videoMeta.sizeBytes)}</span>
            <span>• {videoMeta.width}×{videoMeta.height}</span>
            <span>• {formatDuration(videoMeta.durationSec)}</span>
            {videoMeta.estimatedFps ? <span>• {videoMeta.estimatedFps} fps</span> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={videoMeta.canDecodeWebCodecs ? "primary" : "neutral"}>
            {videoMeta.canDecodeWebCodecs ? "WebCodecs Ready" : "HTML5 Seek"}
          </Badge>
          {targetGeometry && transform.preset !== "original" ? (
            <Badge variant="success">
              Crop → {targetGeometry.outputWidth}×{targetGeometry.outputHeight}
            </Badge>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetWorkspace}
            disabled={disabled}
            aria-label="Remove loaded video"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="relative flex justify-center overflow-hidden rounded-xl border border-border bg-black">
        <div
          ref={stageRef}
          className="relative inline-block max-h-[360px] select-none"
          onPointerDown={(e) => {
            if (!cropRectPct) return;
            setIsDraggingCrop(true);
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFocusFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!isDraggingCrop) return;
            updateFocusFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={() => setIsDraggingCrop(false)}
          onPointerCancel={() => setIsDraggingCrop(false)}
        >
          <video
            ref={videoRef}
            src={videoMeta.previewUrl}
            playsInline
            muted
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              onSeekTimestamp(Number(e.currentTarget.currentTime.toFixed(3)));
            }}
            className="block max-h-[360px] w-auto object-contain"
          />

          {cropRectPct ? (
            <div
              className="pointer-events-none absolute inset-0"
              aria-label="Live output crop frame preview"
            >
              <div
                className="absolute inset-x-0 top-0 bg-black/60"
                style={{ height: `${cropRectPct.topPct}%` }}
              />
              <div
                className="absolute inset-x-0 bottom-0 bg-black/60"
                style={{
                  top: `${cropRectPct.topPct + cropRectPct.heightPct}%`,
                }}
              />
              <div
                className="absolute left-0 bg-black/60"
                style={{
                  top: `${cropRectPct.topPct}%`,
                  height: `${cropRectPct.heightPct}%`,
                  width: `${cropRectPct.leftPct}%`,
                }}
              />
              <div
                className="absolute right-0 bg-black/60"
                style={{
                  top: `${cropRectPct.topPct}%`,
                  height: `${cropRectPct.heightPct}%`,
                  left: `${cropRectPct.leftPct + cropRectPct.widthPct}%`,
                }}
              />

              <div
                className="pointer-events-auto absolute cursor-move border-2 border-primary shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
                style={{
                  left: `${cropRectPct.leftPct}%`,
                  top: `${cropRectPct.topPct}%`,
                  width: `${cropRectPct.widthPct}%`,
                  height: `${cropRectPct.heightPct}%`,
                }}
              >
                <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] text-white">
                  <Move className="h-3 w-3 text-primary" aria-hidden="true" />
                  Drag Focus
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="space-y-2.5 rounded-xl border border-border bg-surface-elevated/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={togglePlayback}
              aria-label={isPlaying ? "Pause video" : "Play video"}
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
              variant="ghost"
              size="sm"
              onClick={() => seekTo(currentTimestampSec - stepSec)}
              title="Step backward 1 frame"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>-1 Frame</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => seekTo(currentTimestampSec + stepSec)}
              title="Step forward 1 frame"
            >
              <span>+1 Frame</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>

          {onGrabCurrentFrame ? (
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={disabled}
              onClick={onGrabCurrentFrame}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Grab Current Frame</span>
            </Button>
          ) : null}
        </div>

        <div className="space-y-1.5">
          {trimRange && videoMeta.durationSec > 0 ? (
            <div className="relative h-2 w-full overflow-hidden rounded-full bg-surface">
              <div
                className="absolute inset-y-0 rounded-full bg-primary/45 border border-primary/70"
                style={{
                  left: `${Math.max(0, Math.min(100, (trimRange.startSec / videoMeta.durationSec) * 100))}%`,
                  width: `${Math.max(
                    1,
                    Math.min(
                      100,
                      ((Math.max(trimRange.startSec, trimRange.endSec) - trimRange.startSec) /
                        videoMeta.durationSec) *
                        100
                    )
                  )}%`,
                }}
                aria-label="Selected video trim portion"
              />
            </div>
          ) : null}

          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={Math.max(0.01, videoMeta.durationSec)}
              step={Math.min(0.05, stepSec)}
              value={Math.min(currentTimestampSec, videoMeta.durationSec)}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="Video frame scrubber"
              className="h-1.5 w-full cursor-pointer accent-primary"
            />
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {currentTimestampSec.toFixed(2)}s / {videoMeta.durationSec.toFixed(2)}s
            </span>
          </div>

          {trimRange ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={() => {
                    const nextStart = Number(currentTimestampSec.toFixed(2));
                    const nextEnd = Math.max(
                      Number((nextStart + 0.05).toFixed(2)),
                      trimRange.endSec
                    );
                    trimRange.onChangeRange(
                      nextStart,
                      Math.min(Number(videoMeta.durationSec.toFixed(2)), nextEnd)
                    );
                  }}
                >
                  Mark Start ({currentTimestampSec.toFixed(2)}s)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={() => {
                    const nextEnd = Number(currentTimestampSec.toFixed(2));
                    const nextStart = Math.min(
                      trimRange.startSec,
                      Math.max(0, Number((nextEnd - 0.05).toFixed(2)))
                    );
                    trimRange.onChangeRange(nextStart, Math.max(0.05, nextEnd));
                  }}
                >
                  Mark End ({currentTimestampSec.toFixed(2)}s)
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={() =>
                    trimRange.onChangeRange(0, Number(videoMeta.durationSec.toFixed(2)))
                  }
                >
                  Full Video
                </Button>
              </div>
              <Badge variant="neutral" className="font-mono text-[10px]">
                Portion: {trimRange.startSec.toFixed(2)}s – {trimRange.endSec.toFixed(2)}s (
                {Math.max(0, trimRange.endSec - trimRange.startSec).toFixed(2)}s)
              </Badge>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
