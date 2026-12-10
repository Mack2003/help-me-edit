"use client";

import * as React from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eraser,
  Film,
  Grid,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AutoSpriteLiveFrame } from "../hooks/useAutoSpriteSheet";
import type { AutoSpriteProgressState } from "../services/autoSpritePipeline";

export interface AutoSpriteLiveProgressProps {
  progressState: AutoSpriteProgressState;
  liveFrames: AutoSpriteLiveFrame[];
  estimatedFrameCount: number;
  removeBackground: boolean;
  sheetFrameCount: number;
  isRunning: boolean;
  selectedFrameName?: string | null;
  refiningFrameName?: string | null;
  onSelectFrame?: (frameName: string) => void;
  onRefineFrame?: (frameName: string) => void;
  onRetryFrame?: (frameName: string) => void;
  onCancel: () => void;
}

type StepVisualState = "pending" | "active" | "done" | "skipped";

function StepPill({
  stepNumber,
  label,
  detail,
  status,
  icon: Icon,
}: {
  stepNumber: number;
  label: string;
  detail: string;
  status: StepVisualState;
  icon: React.ComponentType<{ className?: string }>;
}) {
  const toneClass =
    status === "active"
      ? "border-primary bg-primary/10"
      : status === "done"
        ? "border-emerald-500/40 bg-emerald-500/5"
        : status === "skipped"
          ? "border-border bg-surface-elevated/40 opacity-70"
          : "border-border bg-surface-elevated/40";

  return (
    <div className={`rounded-xl border px-3 py-2.5 transition-colors ${toneClass}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
              status === "active"
                ? "bg-primary text-primary-foreground"
                : status === "done"
                  ? "bg-emerald-600 text-white"
                  : "bg-surface text-muted-foreground border border-border"
            }`}
          >
            {status === "active" ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : status === "done" ? (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            ) : (
              stepNumber
            )}
          </div>
          <Icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        </div>

        <Badge
          variant={
            status === "active"
              ? "primary"
              : status === "done"
                ? "success"
                : "neutral"
          }
          className="shrink-0 text-[10px]"
        >
          {status === "active"
            ? "Live"
            : status === "done"
              ? "Done"
              : status === "skipped"
                ? "Skipped"
                : "Waiting"}
        </Badge>
      </div>
      <div className="mt-1.5 min-w-0">
        <p className="text-xs font-semibold leading-snug text-foreground">{label}</p>
        <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{detail}</p>
      </div>
    </div>
  );
}

export function AutoSpriteLiveProgress({
  progressState,
  liveFrames,
  estimatedFrameCount,
  removeBackground,
  sheetFrameCount,
  isRunning,
  selectedFrameName = null,
  refiningFrameName = null,
  onSelectFrame,
  onRefineFrame,
  onRetryFrame,
  onCancel,
}: AutoSpriteLiveProgressProps) {
  const [gridOpen, setGridOpen] = React.useState(true);
  const [activeOverlayName, setActiveOverlayName] = React.useState<string | null>(null);

  if (!isRunning && liveFrames.length === 0 && progressState.stage === "idle") {
    return null;
  }

  const selectedLiveFrame =
    liveFrames.find((f) => f.name === selectedFrameName) ?? null;

  const totalTarget = Math.max(
    liveFrames.length,
    progressState.totalFrames || estimatedFrameCount
  );
  const extractedCount = liveFrames.length;
  const cutoutReadyCount = liveFrames.filter(
    (f) => f.status === "cutout-ready"
  ).length;
  const activeBgFrame = liveFrames.find((f) => f.status === "removing-bg");

  // Compute exact 3-step live visual states
  const step1Status: StepVisualState =
    progressState.stage === "cropping-extracting"
      ? "active"
      : progressState.stage === "removing-bg" ||
          progressState.stage === "packing" ||
          progressState.stage === "completed"
        ? "done"
        : extractedCount > 0
          ? "done"
          : "pending";

  const step2Status: StepVisualState = !removeBackground
    ? "skipped"
    : progressState.stage === "removing-bg"
      ? "active"
      : progressState.stage === "packing" || progressState.stage === "completed"
        ? "done"
        : "pending";

  const step3Status: StepVisualState =
    progressState.stage === "completed"
      ? "done"
      : progressState.stage === "packing" ||
          (sheetFrameCount > 0 && isRunning)
        ? "active"
        : "pending";

  return (
    <section
      aria-label="Live Auto Sprite Pipeline Progress"
      className="overflow-hidden rounded-2xl border border-border bg-surface"
    >
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isRunning ? (
              <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            )}
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {progressState.stage === "completed"
                  ? "Auto Sprite Sheet Updated"
                  : isRunning
                    ? "Live Auto Sprite Pipeline"
                    : "Auto Sprite Frame Progress"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {progressState.message ||
                  "Trimming video frames, isolating subjects, and syncing Sprite Sheet..."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={progressState.stage === "completed" ? "success" : "primary"}>
              <span className="font-mono tabular-nums">
                {progressState.stage === "completed" ? 100 : progressState.progress}%
              </span>
            </Badge>
            {isRunning ? (
              <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </Button>
            ) : null}
          </div>
        </div>

        {/* Overall pipeline bar */}
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated"
          role="progressbar"
          aria-valuenow={progressState.stage === "completed" ? 100 : progressState.progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full bg-primary transition-all duration-150"
            style={{
              width: `${
                progressState.stage === "completed" ? 100 : progressState.progress
              }%`,
            }}
          />
        </div>

        {/* 3-Step Live Stage Tracker */}
        <div className="grid gap-2 sm:grid-cols-3">
          <StepPill
            stepNumber={1}
            label="Trimming & Extracting Frames"
            detail={
              totalTarget > 0
                ? `${extractedCount}/${totalTarget} cropped frames`
                : "Preparing crop geometry"
            }
            status={step1Status}
            icon={Film}
          />
          <StepPill
            stepNumber={2}
            label="Removing Frame Backgrounds"
            detail={
              !removeBackground
                ? "Disabled (raw crops kept)"
                : activeBgFrame
                  ? `Frame #${activeBgFrame.index} · ${activeBgFrame.progress}%`
                  : totalTarget > 0
                    ? `${cutoutReadyCount}/${totalTarget} cutouts ready`
                    : "Waiting for frames"
            }
            status={step2Status}
            icon={Eraser}
          />
          <StepPill
            stepNumber={3}
            label={
              progressState.stage === "completed"
                ? "Sprite Sheet Updated"
                : "Updating Sprite Sheet"
            }
            detail={
              progressState.stage === "completed"
                ? `Sprite sheet updated (${sheetFrameCount} tiles)`
                : sheetFrameCount > 0
                  ? `${sheetFrameCount} tiles synced live`
                  : "Waiting for tiles"
            }
            status={step3Status}
            icon={Grid}
          />
        </div>
      </div>

      {/* Collapsible Per-Frame Live Progress Grid */}
      {liveFrames.length > 0 ? (
        <div className="border-t border-border">
          <button
            type="button"
            onClick={() => setGridOpen((v) => !v)}
            aria-expanded={gridOpen}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-surface-elevated cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              {gridOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              )}
              <span>Per-Frame Extraction &amp; BG Removal Progress</span>
              <Badge variant="neutral" className="font-mono text-[10px]">
                {liveFrames.length}
              </Badge>
            </span>
            <span className="text-[11px] text-muted-foreground">
              {gridOpen ? "Collapse" : "Expand"}
            </span>
          </button>

          {gridOpen ? (
            <div className="grid grid-cols-2 gap-2.5 px-4 pb-4 sm:grid-cols-3 md:grid-cols-4">
              {liveFrames.map((item) => {
                const statusLabel =
                  item.status === "cutout-ready"
                    ? (item.refinePass ?? 0) > 0
                      ? "Refined"
                      : "Cutout Ready"
                    : item.status === "removing-bg"
                      ? "Removing BG"
                      : removeBackground
                        ? "Extracted · Queued"
                        : "Extracted";
                const isSelected = selectedLiveFrame?.name === item.name && !isRunning;
                const canActOnItem = !isRunning && Boolean(onRefineFrame || onRetryFrame);

                return (
                  <div
                    key={item.name}
                    role={onSelectFrame ? "button" : undefined}
                    tabIndex={onSelectFrame ? 0 : undefined}
                    onClick={() => {
                      onSelectFrame?.(item.name);
                      if (!isRunning) {
                        setActiveOverlayName((cur) => (cur === item.name ? null : item.name));
                      }
                    }}
                    onMouseLeave={() => {
                      if (activeOverlayName === item.name) setActiveOverlayName(null);
                    }}
                    onKeyDown={(e) => {
                      if (onSelectFrame && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        onSelectFrame(item.name);
                        if (!isRunning) {
                          setActiveOverlayName((cur) => (cur === item.name ? null : item.name));
                        }
                      }
                    }}
                    className={`group relative aspect-square overflow-hidden rounded-xl border bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:14px_14px] transition-all ${
                      onSelectFrame ? "cursor-pointer" : ""
                    } ${
                      isSelected
                        ? "border-primary ring-2 ring-primary/45"
                        : "border-border hover:border-primary/45"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.previewUrl}
                      alt={item.name}
                      className="h-full w-full object-contain"
                    />

                    <div className="pointer-events-none absolute inset-x-1.5 top-1.5 z-20 flex items-center justify-between gap-1">
                      <span className="rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                        #{item.index}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          item.status === "cutout-ready"
                            ? "border-emerald-400/50 bg-emerald-950/90 text-emerald-200"
                            : item.status === "removing-bg"
                              ? "border-teal-400/50 bg-black/85 text-teal-200"
                              : "border-white/20 bg-black/75 text-white"
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    {/* Clean centered hover overlay scrim with buttons stacked one by one */}
                    {canActOnItem ? (
                      <div
                        className={`absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/65 p-3 pb-8 backdrop-blur-[2px] transition-opacity duration-150 ${
                          refiningFrameName === item.name || activeOverlayName === item.name
                            ? "opacity-100 pointer-events-auto"
                            : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex w-24 max-w-full flex-col gap-1.5">
                          {onRefineFrame ? (
                            <button
                              type="button"
                              onClick={() => onRefineFrame(item.name)}
                              disabled={refiningFrameName === item.name}
                              aria-label={`Refine auto frame ${item.index}`}
                              title="Open brush refiner on this edited frame"
                              className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-teal-400/60 bg-teal-950/90 px-2.5 text-[11px] font-semibold text-teal-100 shadow-sm transition-colors hover:bg-primary hover:text-primary-foreground cursor-pointer disabled:opacity-60"
                            >
                              {refiningFrameName === item.name ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Sparkles className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Refine</span>
                            </button>
                          ) : null}
                          {onRetryFrame ? (
                            <button
                              type="button"
                              onClick={() => onRetryFrame(item.name)}
                              disabled={refiningFrameName === item.name}
                              aria-label={`Retry auto frame ${item.index}`}
                              title="Recreate background removal from original video frame"
                              className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-black/80 px-2.5 text-[11px] font-semibold text-white shadow-sm transition-colors hover:bg-white/20 cursor-pointer disabled:opacity-60"
                            >
                              {refiningFrameName === item.name ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Retry</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {/* Dark bottom gradient with per-frame filename, percentage & progress bar */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 space-y-1 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-2 pb-2 pt-5">
                      <div className="flex items-center justify-between gap-1 text-[10px] text-white">
                        <span className="truncate font-mono">{item.name}</span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-teal-300">
                          {item.progress}%
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/20">
                        <div
                          className={`h-full transition-all duration-150 ${
                            item.status === "cutout-ready"
                              ? "bg-emerald-400"
                              : "bg-teal-400"
                          }`}
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
