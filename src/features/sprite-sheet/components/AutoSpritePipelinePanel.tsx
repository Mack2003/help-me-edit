"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Crop,
  Eraser,
  Loader2,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { MAX_SAFE_EXTRACTED_FRAMES } from "@/features/frame-extractor/services/frameExtractorEngine";
import type { VideoSourceMetadata } from "@/features/frame-extractor/types";
import {
  FRAME_ASPECT_PRESETS,
  type ComputedFrameGeometry,
  type FrameAspectPreset,
  type FrameFitMode,
  type FrameTransformConfig,
} from "@/lib/media/frameTransform";
import {
  formatUniformSpriteFrameName,
  type AutoSpriteConfig,
  type AutoSpriteFrameCalculation,
  type AutoSpritePortionMode,
  type AutoSpriteProgressState,
} from "../services/autoSpritePipeline";

export interface AutoSpritePipelinePanelProps {
  config: AutoSpriteConfig;
  videoMeta: VideoSourceMetadata | null;
  currentTimestampSec: number;
  targetGeometry: ComputedFrameGeometry | null;
  frameCalculation: AutoSpriteFrameCalculation;
  estimatedFrameCount: number;
  progressState: AutoSpriteProgressState;
  isProbing: boolean;
  isRunning: boolean;
  onUpdateConfig: (patch: Partial<AutoSpriteConfig>) => void;
  onUpdateTransform: (patch: Partial<FrameTransformConfig>) => void;
  onRunPipeline: () => void;
  onCancelPipeline: () => void;
}

const AUTO_FPS_PRESETS = [1, 2, 4, 8, 12] as const;
const FIXED_WINDOW_PRESETS = [0.5, 1, 1.5, 2] as const;

function StepCard({
  title,
  subtitle,
  icon: Icon,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-elevated/35">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-surface-elevated cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <Icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">{title}</p>
            <p className="truncate text-[10px] text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {badge ? (
          <Badge variant="neutral" className="shrink-0 font-mono text-[10px]">
            {badge}
          </Badge>
        ) : null}
      </button>
      {open ? <div className="space-y-3 border-t border-border px-3 py-3">{children}</div> : null}
    </div>
  );
}

export function AutoSpritePipelinePanel({
  config,
  videoMeta,
  currentTimestampSec,
  targetGeometry,
  frameCalculation,
  estimatedFrameCount,
  progressState,
  isProbing,
  isRunning,
  onUpdateConfig,
  onUpdateTransform,
  onRunPipeline,
  onCancelPipeline,
}: AutoSpritePipelinePanelProps) {
  const activePreset = FRAME_ASPECT_PRESETS.find((p) => p.id === config.transform.preset);
  const cropBadge = targetGeometry
    ? `${targetGeometry.outputWidth}×${targetGeometry.outputHeight}`
    : activePreset?.ratioLabel ?? "1:1";

  const duration = videoMeta?.durationSec ?? 0;
  const sampleFilename = formatUniformSpriteFrameName(config.filenamePrefix, 1, 0);

  const handlePresetSelect = (presetId: FrameAspectPreset) => {
    if (presetId === "custom") {
      onUpdateTransform({
        preset: "custom",
        customWidth: config.transform.customWidth ?? videoMeta?.width ?? 512,
        customHeight: config.transform.customHeight ?? videoMeta?.height ?? 512,
      });
    } else {
      onUpdateTransform({ preset: presetId });
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Wand2 className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Auto Sprite Pipeline</span>
        </CardTitle>
        <CardDescription>
          Video Crop → Extract Frames → Remove BG → Arrange Serial Sheet
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* Step 1: Frame Size & Crop Geometry (Square 1:1 by default) */}
        <StepCard
          title="1. Video Crop & Frame Size"
          subtitle="Square 1:1 default or custom aspect"
          icon={Crop}
          badge={cropBadge}
        >
          <div className="space-y-1.5">
            <Label>Crop Aspect Ratio</Label>
            <div
              className="grid grid-cols-2 gap-1.5"
              role="group"
              aria-label="Auto sprite crop ratio presets"
            >
              {FRAME_ASPECT_PRESETS.map((preset) => {
                const active = config.transform.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePresetSelect(preset.id)}
                    className={`flex items-center justify-between rounded-lg border px-2 py-1 text-left text-[11px] transition-colors cursor-pointer ${
                      active
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-surface text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span className="truncate font-medium">{preset.label}</span>
                    <span className="ml-1 shrink-0 font-mono text-[10px] opacity-80">
                      {preset.ratioLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {config.transform.preset === "custom" ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="auto-custom-width">Width (px)</Label>
                <Input
                  id="auto-custom-width"
                  type="number"
                  min={16}
                  max={4096}
                  value={config.transform.customWidth ?? 512}
                  onChange={(e) =>
                    onUpdateTransform({
                      customWidth: Math.max(16, Math.round(Number(e.target.value) || 512)),
                    })
                  }
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="auto-custom-height">Height (px)</Label>
                <Input
                  id="auto-custom-height"
                  type="number"
                  min={16}
                  max={4096}
                  value={config.transform.customHeight ?? 512}
                  onChange={(e) =>
                    onUpdateTransform({
                      customHeight: Math.max(16, Math.round(Number(e.target.value) || 512)),
                    })
                  }
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}

          {config.transform.preset !== "original" ? (
            <div className="space-y-2">
              <div className="space-y-1">
                <Label htmlFor="auto-fit-mode">Crop Behavior</Label>
                <Select
                  id="auto-fit-mode"
                  value={config.transform.fitMode}
                  onChange={(e) =>
                    onUpdateTransform({ fitMode: e.target.value as FrameFitMode })
                  }
                >
                  <option value="crop">Crop to Fill (Smart Reframe)</option>
                  <option value="contain">Fit Whole Frame (Transparent Pad)</option>
                  <option value="stretch">Stretch to Frame Box</option>
                </Select>
              </div>

              {config.transform.fitMode === "crop" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <Label htmlFor="auto-focus-x">Focus X</Label>
                      <span className="font-mono">{Math.round(config.transform.focusX * 100)}%</span>
                    </div>
                    <Slider
                      id="auto-focus-x"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(config.transform.focusX * 100)}
                      onValueChange={(v) => onUpdateTransform({ focusX: v / 100 })}
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <Label htmlFor="auto-focus-y">Focus Y</Label>
                      <span className="font-mono">{Math.round(config.transform.focusY * 100)}%</span>
                    </div>
                    <Slider
                      id="auto-focus-y"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(config.transform.focusY * 100)}
                      onValueChange={(v) => onUpdateTransform({ focusY: v / 100 })}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1">
            <Label htmlFor="auto-max-edge">Max Frame Edge</Label>
            <Select
              id="auto-max-edge"
              value={
                config.transform.maxEdgePx === null
                  ? "native"
                  : String(config.transform.maxEdgePx)
              }
              onChange={(e) => {
                const raw = e.target.value;
                onUpdateTransform({
                  maxEdgePx: raw === "native" ? null : Number(raw),
                });
              }}
            >
              <option value="512">512 px (Recommended Sprite Size)</option>
              <option value="256">256 px (Compact Game Tile)</option>
              <option value="128">128 px (Crisp Pixel Sprite)</option>
              <option value="1024">1024 px (HD Sprite)</option>
              <option value="native">Native Video Resolution</option>
            </Select>
          </div>
        </StepCard>

        {/* Step 2: Fixed Video Portion, Frame Extraction Rate & Uniform Serial Naming */}
        <StepCard
          title="2. Video Portion & Frame Extraction"
          subtitle="Trim portion + cadence + clip prefix"
          icon={Clock}
          badge={`${estimatedFrameCount} est.`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="auto-portion-mode">Video Portion</Label>
              <span className="font-mono text-[10px] text-primary">
                {config.startSec.toFixed(2)}s –{" "}
                {(config.endSec > config.startSec ? config.endSec : duration).toFixed(2)}s
              </span>
            </div>
            <Select
              id="auto-portion-mode"
              value={config.portionMode ?? "full"}
              onChange={(e) => {
                const nextMode = e.target.value as AutoSpritePortionMode;
                const dur = Math.max(0.1, duration || 1);
                if (nextMode === "full") {
                  onUpdateConfig({
                    portionMode: "full",
                    startSec: 0,
                    endSec: Number(dur.toFixed(2)),
                  });
                } else if (nextMode === "fixed-window") {
                  const win = Math.min(dur, config.fixedWindowSec ?? 1.0);
                  const anchor = Math.min(
                    Math.max(0, Number(currentTimestampSec.toFixed(2))),
                    Math.max(0, Number((dur - win).toFixed(2)))
                  );
                  onUpdateConfig({
                    portionMode: "fixed-window",
                    fixedWindowSec: win,
                    startSec: anchor,
                    endSec: Number(Math.min(dur, anchor + win).toFixed(2)),
                  });
                } else {
                  onUpdateConfig({ portionMode: "custom" });
                }
              }}
            >
              <option value="full">Full Video Duration</option>
              <option value="custom">Custom Trim Range (Start → End)</option>
              <option value="fixed-window">Fixed Duration Portion Window</option>
            </Select>
          </div>

          {config.portionMode === "fixed-window" ? (
            <div className="space-y-2 rounded-lg border border-border bg-surface p-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-foreground">Fixed Window Length</span>
                <span className="font-mono text-primary">
                  {(config.fixedWindowSec ?? 1.0).toFixed(2)}s
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {FIXED_WINDOW_PRESETS.map((winSec) => (
                  <button
                    key={winSec}
                    type="button"
                    onClick={() => {
                      const dur = Math.max(0.1, duration || winSec);
                      const clampedWin = Math.min(dur, winSec);
                      const maxStart = Math.max(0, dur - clampedWin);
                      const start = Math.min(config.startSec, maxStart);
                      onUpdateConfig({
                        portionMode: "fixed-window",
                        fixedWindowSec: winSec,
                        startSec: Number(start.toFixed(2)),
                        endSec: Number(Math.min(dur, start + clampedWin).toFixed(2)),
                      });
                    }}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      Math.abs((config.fixedWindowSec ?? 1.0) - winSec) < 0.02
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-surface-elevated text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {winSec}s
                  </button>
                ))}
                <Input
                  type="number"
                  aria-label="Custom fixed portion length seconds"
                  min={0.1}
                  max={Math.max(1, duration || 600)}
                  step={0.1}
                  value={config.fixedWindowSec ?? 1.0}
                  onChange={(e) => {
                    const dur = Math.max(0.1, duration || 10);
                    const win = Math.max(0.1, Math.min(dur, Number(e.target.value) || 1));
                    const start = Math.min(config.startSec, Math.max(0, dur - win));
                    onUpdateConfig({
                      portionMode: "fixed-window",
                      fixedWindowSec: win,
                      startSec: Number(start.toFixed(2)),
                      endSec: Number(Math.min(dur, start + win).toFixed(2)),
                    });
                  }}
                  className="h-6 w-16 px-1.5 font-mono text-[11px]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span>Window Start</span>
                  <button
                    type="button"
                    onClick={() => {
                      const dur = Math.max(0.1, duration || 1);
                      const win = Math.min(dur, config.fixedWindowSec ?? 1.0);
                      const anchor = Math.min(
                        currentTimestampSec,
                        Math.max(0, dur - win)
                      );
                      onUpdateConfig({
                        startSec: Number(anchor.toFixed(2)),
                        endSec: Number(Math.min(dur, anchor + win).toFixed(2)),
                      });
                    }}
                    className="text-[10px] font-medium text-primary hover:underline cursor-pointer"
                  >
                    Anchor at Playhead ({currentTimestampSec.toFixed(2)}s)
                  </button>
                </div>
                <Slider
                  min={0}
                  max={Math.max(0.1, Number(Math.max(0, (duration || 1) - (config.fixedWindowSec ?? 1)).toFixed(2)))}
                  step={0.05}
                  value={Math.min(
                    config.startSec,
                    Math.max(0, (duration || 1) - (config.fixedWindowSec ?? 1))
                  )}
                  onValueChange={(nextStart) => {
                    const dur = Math.max(0.1, duration || 1);
                    const win = Math.min(dur, config.fixedWindowSec ?? 1.0);
                    onUpdateConfig({
                      startSec: Number(nextStart.toFixed(2)),
                      endSec: Number(Math.min(dur, nextStart + win).toFixed(2)),
                    });
                  }}
                />
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="auto-sprite-fps">Frames Per Second</Label>
              <span className="font-mono text-primary">{config.framesPerSecond} fps</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AUTO_FPS_PRESETS.map((fps) => (
                <button
                  key={fps}
                  type="button"
                  onClick={() => onUpdateConfig({ framesPerSecond: fps })}
                  className={`rounded-md border px-2 py-1 font-mono text-[11px] cursor-pointer ${
                    Math.abs(config.framesPerSecond - fps) < 0.01
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {fps}x
                </button>
              ))}
              <Input
                id="auto-sprite-fps"
                type="number"
                min={0.5}
                max={30}
                step={0.5}
                value={config.framesPerSecond}
                onChange={(e) =>
                  onUpdateConfig({
                    framesPerSecond: Math.max(0.5, Math.min(30, Number(e.target.value) || 1)),
                  })
                }
                className="h-7 w-16 px-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="auto-start-sec">Start (s)</Label>
              <Input
                id="auto-start-sec"
                type="number"
                min={0}
                max={Math.max(0, duration)}
                step={0.05}
                value={config.startSec}
                onChange={(e) => {
                  const s = Math.max(0, Math.min(duration || 3600, Number(e.target.value) || 0));
                  const win = config.fixedWindowSec ?? 1;
                  onUpdateConfig({
                    portionMode:
                      config.portionMode === "fixed-window" ? "fixed-window" : "custom",
                    startSec: s,
                    ...(config.portionMode === "fixed-window"
                      ? { endSec: Number(Math.min(duration || s + win, s + win).toFixed(2)) }
                      : {}),
                  });
                }}
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="auto-end-sec">End (s)</Label>
              <Input
                id="auto-end-sec"
                type="number"
                min={0}
                max={Math.max(0, duration || 3600)}
                step={0.05}
                value={config.endSec}
                onChange={(e) =>
                  onUpdateConfig({
                    portionMode: "custom",
                    endSec: Math.max(config.startSec, Number(e.target.value) || 0),
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="auto-max-frames">Max Frames</Label>
              <Input
                id="auto-max-frames"
                type="number"
                min={1}
                max={MAX_SAFE_EXTRACTED_FRAMES}
                value={config.maxFramesLimit}
                onChange={(e) =>
                  onUpdateConfig({
                    maxFramesLimit: Math.max(
                      1,
                      Math.min(
                        MAX_SAFE_EXTRACTED_FRAMES,
                        Math.round(Number(e.target.value) || 1)
                      )
                    ),
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>

          {/* Clear one-row live calculation overview: FPS × selected seconds = calculated frames */}
          <div
            aria-live="polite"
            aria-label="Calculated frame extraction overview"
            title={`${config.framesPerSecond} fps × ${frameCalculation.selectedSeconds.toFixed(
              2
            )}s selected = ${estimatedFrameCount} frames (Max Frames auto-updated to ${
              config.maxFramesLimit
            })`}
            className="flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/8 px-2.5 py-1.5 font-mono text-[11px] tabular-nums"
          >
            <span className="truncate text-muted-foreground">
              <strong className="text-foreground">{config.framesPerSecond} fps</strong>
              {" × "}
              <strong className="text-foreground">
                {frameCalculation.selectedSeconds.toFixed(2)}s
              </strong>
              {videoMeta && config.maxFramesLimit < frameCalculation.calculatedFrames
                ? ` · max ${config.maxFramesLimit}`
                : frameCalculation.isAtSafeCeiling
                ? ` · max ${MAX_SAFE_EXTRACTED_FRAMES}`
                : ""}
            </span>
            <span className="shrink-0 font-semibold text-primary">
              = {estimatedFrameCount} {estimatedFrameCount === 1 ? "frame" : "frames"}
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <Label htmlFor="auto-prefix-input">Clip / Animation Name</Label>
              <span className="font-mono text-[10px] text-primary">{sampleFilename}</span>
            </div>
            <Input
              id="auto-prefix-input"
              value={config.filenamePrefix}
              onChange={(e) => onUpdateConfig({ filenamePrefix: e.target.value })}
              placeholder="sprite_frame"
              className="h-8 font-mono text-xs"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2">
            <div>
              <p className="text-xs font-medium text-foreground">Append Clip to Sheet</p>
              <p className="text-[10px] text-muted-foreground">
                Add this extracted clip after existing frames
              </p>
            </div>
            <Switch
              id="auto-append-clip-toggle"
              checked={Boolean(config.appendToExisting)}
              onCheckedChange={(checked) => onUpdateConfig({ appendToExisting: checked })}
              aria-label="Append extracted clip to existing sprite sheet"
            />
          </div>
        </StepCard>

        {/* Step 3: Background Removal Toggle */}
        <StepCard
          title="3. AI Background Removal"
          subtitle="Isolate foreground subject per frame"
          icon={Eraser}
          badge={config.removeBackground ? "ON" : "Skipped"}
        >
          <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2">
            <div>
              <p className="text-xs font-medium text-foreground">Remove Frame Backgrounds</p>
              <p className="text-[11px] text-muted-foreground">
                On-device AI cutout + guided edge refinement
              </p>
            </div>
            <Switch
              id="auto-remove-bg-toggle"
              checked={config.removeBackground}
              onCheckedChange={(checked) => onUpdateConfig({ removeBackground: checked })}
              aria-label="Enable automatic frame background removal"
            />
          </div>
        </StepCard>

        {/* Execute Pipeline CTA / Live Progress */}
        {isRunning ? (
          <div className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                <span>
                  {progressState.stage === "cropping-extracting"
                    ? "Step 1/3: Trimming & Extracting"
                    : progressState.stage === "removing-bg"
                    ? `Step 2/3: Removing BG (${progressState.currentFrame}/${progressState.totalFrames})`
                    : "Step 3/3: Updating Sprite Sheet"}
                </span>
              </span>
              <span className="font-mono text-primary">{progressState.progress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full bg-primary transition-all duration-150"
                style={{ width: `${progressState.progress}%` }}
              />
            </div>
            {progressState.message ? (
              <p className="truncate text-[11px] text-muted-foreground">
                {progressState.message}
              </p>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={onCancelPipeline}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel Auto Pipeline</span>
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={!videoMeta || isProbing || estimatedFrameCount === 0}
            onClick={onRunPipeline}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {videoMeta
                ? `Generate Auto Sprite Sheet (${estimatedFrameCount} frames)`
                : "Upload Video to Start"}
            </span>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
