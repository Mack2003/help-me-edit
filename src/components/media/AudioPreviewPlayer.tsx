"use client";

import * as React from "react";
import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_AUDIO_EDIT_CONFIG,
  hasActiveAudioEdits,
  type AudioEditPipelineConfig,
} from "@/lib/audio/audioEffects";
import { WebAudioLivePreviewController } from "@/lib/audio/webAudioPreview";
import { cn } from "@/lib/utilities/cn";
import { formatBytes, formatDuration, formatSizeDelta } from "@/lib/utilities/format";

export interface AudioPreviewPlayerProps {
  title: string;
  peaks: number[];
  durationSec?: number;
  sampleRate?: number;
  channels?: number;
  sourceUrl?: string;
  outputUrl?: string;
  outputName?: string;
  sourceBytes: number;
  outputBytes?: number;
  trimEnabled?: boolean;
  trimStartSec?: number;
  trimEndSec?: number;
  liveEditConfig?: AudioEditPipelineConfig;
}

export function AudioPreviewPlayer({
  title,
  peaks,
  durationSec,
  sampleRate,
  channels,
  sourceUrl,
  outputUrl,
  outputName,
  sourceBytes,
  outputBytes,
  trimEnabled = false,
  trimStartSec = 0,
  trimEndSec,
  liveEditConfig,
}: AudioPreviewPlayerProps) {
  const sourceAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const fxControllerRef = React.useRef<WebAudioLivePreviewController | null>(null);
  const [livePreviewEnabled, setLivePreviewEnabled] = React.useState(true);

  const editCfg = liveEditConfig ?? DEFAULT_AUDIO_EDIT_CONFIG;
  const editsActive = hasActiveAudioEdits(editCfg);

  React.useEffect(() => {
    const controller = fxControllerRef.current;
    return () => {
      controller?.dispose();
    };
  }, []);

  React.useEffect(() => {
    const el = sourceAudioRef.current;
    if (!el || !sourceUrl) return;
    if (!fxControllerRef.current) {
      fxControllerRef.current = new WebAudioLivePreviewController();
    }
    const ctrl = fxControllerRef.current;
    if (ctrl.attach(el)) {
      ctrl.applyConfig(editCfg, !livePreviewEnabled || !editsActive);
    }
  }, [sourceUrl, editCfg, livePreviewEnabled, editsActive]);

  const totalDur = durationSec && durationSec > 0 ? durationSec : 0;
  const startRatio =
    totalDur > 0 && trimEnabled ? Math.max(0, Math.min(1, trimStartSec / totalDur)) : 0;
  const endRatio =
    totalDur > 0 && trimEnabled && typeof trimEndSec === "number"
      ? Math.max(startRatio, Math.min(1, trimEndSec / totalDur))
      : 1;

  const cutStartRatio =
    totalDur > 0 && editCfg.cutMiddleEnabled
      ? Math.max(0, Math.min(1, editCfg.cutMiddleStartSec / totalDur))
      : -1;
  const cutEndRatio =
    totalDur > 0 && editCfg.cutMiddleEnabled
      ? Math.max(cutStartRatio, Math.min(1, editCfg.cutMiddleEndSec / totalDur))
      : -1;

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
            {typeof durationSec === "number" ? (
              <span>• {formatDuration(durationSec)}</span>
            ) : null}
            {typeof sampleRate === "number" ? (
              <span>• {(sampleRate / 1000).toFixed(1)} kHz</span>
            ) : null}
            {typeof channels === "number" ? (
              <span>• {channels === 1 ? "Mono" : `${channels}ch`}</span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editsActive && sourceUrl ? (
            <button
              type="button"
              onClick={() => setLivePreviewEnabled((v) => !v)}
              aria-pressed={livePreviewEnabled}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                livePreviewEnabled
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface-elevated text-muted-foreground"
              )}
              title="Hear Gain, EQ, High/Low-pass, Compression & Speed live via Web Audio API"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>Live FX Preview: {livePreviewEnabled ? "ON" : "OFF"}</span>
            </button>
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

      {/* Waveform Bar Visualization with Trim + Cut-Out Middle Highlights */}
      <div className="space-y-1">
        <div
          className="flex h-16 items-end gap-[3px] rounded-xl border border-border/70 bg-surface-elevated px-3 py-2.5"
          aria-label="Audio waveform preview"
        >
          {peaks.map((peak, idx) => {
            const pos = (idx + 0.5) / peaks.length;
            const inCut =
              editCfg.cutMiddleEnabled &&
              cutEndRatio > cutStartRatio &&
              pos >= cutStartRatio &&
              pos <= cutEndRatio;
            const inTrim = !trimEnabled || (pos >= startRatio && pos <= endRatio);
            return (
              <div
                key={idx}
                className={cn(
                  "flex-1 rounded-full transition-colors duration-150",
                  inCut
                    ? "bg-destructive/80"
                    : inTrim
                    ? "bg-primary"
                    : "bg-border"
                )}
                style={{ height: `${Math.round(peak * 100)}%` }}
              />
            );
          })}
        </div>

        {(trimEnabled || editCfg.cutMiddleEnabled) && totalDur > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
            {trimEnabled ? (
              <span>
                Keep: <strong className="font-mono text-primary">{trimStartSec.toFixed(1)}s</strong>{" "}
                →{" "}
                <strong className="font-mono text-primary">
                  {(trimEndSec ?? totalDur).toFixed(1)}s
                </strong>
              </span>
            ) : (
              <span />
            )}
            {editCfg.cutMiddleEnabled ? (
              <span>
                Cut out:{" "}
                <strong className="font-mono text-destructive">
                  {editCfg.cutMiddleStartSec.toFixed(1)}s–{editCfg.cutMiddleEndSec.toFixed(1)}s
                </strong>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {sourceUrl ? (
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              {editsActive && livePreviewEnabled
                ? "Source + Live Web Audio FX"
                : "Original Audio"}
            </p>
            <audio
              ref={sourceAudioRef}
              controls
              src={sourceUrl}
              className="h-9 w-full"
              preload="metadata"
              onPlay={() => {
                if (!fxControllerRef.current || !sourceAudioRef.current) return;
                if (fxControllerRef.current.attach(sourceAudioRef.current)) {
                  fxControllerRef.current.applyConfig(
                    editCfg,
                    !livePreviewEnabled || !editsActive
                  );
                }
              }}
            />
          </div>
        ) : null}

        {outputUrl ? (
          <div className="space-y-1">
            <p className="text-xs font-medium text-primary">
              Processed Output {outputName ? `(${outputName})` : ""}
            </p>
            <audio controls src={outputUrl} className="h-9 w-full" preload="metadata" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
