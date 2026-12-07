"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Crop,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  SlidersHorizontal,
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
import {
  FRAME_ASPECT_PRESETS,
  type ComputedFrameGeometry,
  type FrameAspectPreset,
  type FrameFitMode,
  type FrameTransformConfig,
} from "@/lib/media/frameTransform";
import type { EncodableImageFormat } from "@/lib/media/imageEncoder";
import type {
  ExtractionCadenceMode,
  FrameExtractionOptions,
  FrameExtractionStatus,
  VideoSourceMetadata,
} from "../types";

export interface FrameSettingsPanelProps {
  options: FrameExtractionOptions;
  videoMeta: VideoSourceMetadata | null;
  targetGeometry: ComputedFrameGeometry | null;
  estimatedFrameCount: number;
  status: FrameExtractionStatus;
  progress: number;
  statusMessage: string;
  onUpdateOptions: (patch: Partial<FrameExtractionOptions>) => void;
  onUpdateTransform: (patch: Partial<FrameTransformConfig>) => void;
  onExtract: () => void;
  onCancel: () => void;
}

const FPS_PRESETS = [0.5, 1, 2, 5, 10] as const;

const IMAGE_FORMAT_OPTIONS: Array<{
  id: EncodableImageFormat;
  label: string;
  hint: string;
}> = [
  { id: "webp", label: "WebP", hint: "Small & sharp" },
  { id: "jpeg", label: "JPEG", hint: "Universal" },
  { id: "png", label: "PNG", hint: "Lossless alpha" },
  { id: "avif", label: "AVIF", hint: "Max compression" },
];

const QUALITY_PRESETS = [
  { id: "smallest", label: "Smallest", quality: 65, lossless: false },
  { id: "balanced", label: "Balanced", quality: 88, lossless: false },
  { id: "high", label: "High Quality", quality: 95, lossless: false },
] as const;

interface SectionToggleProps {
  title: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  open: boolean;
  onToggle: () => void;
  badge?: string;
  children: React.ReactNode;
}

function CollapsibleSection({
  title,
  subtitle,
  icon: Icon,
  open,
  onToggle,
  badge,
  children,
}: SectionToggleProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-elevated/40">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-elevated cursor-pointer"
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
            {subtitle ? (
              <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {badge ? (
          <Badge variant="neutral" className="shrink-0 font-mono text-[10px]">
            {badge}
          </Badge>
        ) : null}
      </button>
      {open ? <div className="space-y-3 border-t border-border px-3.5 py-3">{children}</div> : null}
    </div>
  );
}

export function FrameSettingsPanel({
  options,
  videoMeta,
  targetGeometry,
  estimatedFrameCount,
  status,
  progress,
  statusMessage,
  onUpdateOptions,
  onUpdateTransform,
  onExtract,
  onCancel,
}: FrameSettingsPanelProps) {
  const [cadenceOpen, setCadenceOpen] = React.useState(true);
  const [sizingOpen, setSizingOpen] = React.useState(true);
  const [formatOpen, setFormatOpen] = React.useState(true);

  const isBusy = status === "probing" || status === "extracting";
  const isPngLossless = options.outputFormat === "png";
  const canToggleLossless = options.outputFormat === "webp" || options.outputFormat === "png";
  const showQualitySlider = !isPngLossless && !(canToggleLossless && options.lossless);

  const duration = videoMeta?.durationSec ?? 0;
  const activePresetSpec = FRAME_ASPECT_PRESETS.find((p) => p.id === options.transform.preset);
  const geometryBadge = targetGeometry
    ? `${targetGeometry.outputWidth}×${targetGeometry.outputHeight}`
    : activePresetSpec?.ratioLabel ?? "Source";

  const handlePresetSelect = (presetId: FrameAspectPreset) => {
    if (presetId === "custom") {
      onUpdateTransform({
        preset: "custom",
        customWidth: options.transform.customWidth ?? videoMeta?.width ?? 1080,
        customHeight: options.transform.customHeight ?? videoMeta?.height ?? 1080,
      });
    } else {
      onUpdateTransform({ preset: presetId });
    }
  };

  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Frame Extraction Studio</span>
        </CardTitle>
        <CardDescription>
          Composable pipeline: Video Decode → Reframe → Image Encode
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3.5">
        {/* Section 1: Cadence & Range */}
        <CollapsibleSection
          title="1. Cadence & Time Range"
          subtitle="Frames per second or exact timestamp"
          icon={Clock}
          open={cadenceOpen}
          onToggle={() => setCadenceOpen((v) => !v)}
          badge={
            options.cadenceMode === "single-frame"
              ? "1 frame"
              : `${estimatedFrameCount} est.`
          }
        >
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-surface p-1">
            {(
              [
                { id: "fps", label: "Interval (FPS)", icon: Layers },
                { id: "single-frame", label: "Single Frame", icon: Film },
              ] as Array<{ id: ExtractionCadenceMode; label: string; icon: typeof Film }>
            ).map((mode) => {
              const Icon = mode.icon;
              const active = options.cadenceMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateOptions({ cadenceMode: mode.id })}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-surface-elevated text-foreground border border-border shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>

          {options.cadenceMode === "fps" ? (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="custom-fps-input">Frames Per Second (FPS)</Label>
                  <span className="font-mono text-xs text-primary">
                    {options.framesPerSecond} fps
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FPS_PRESETS.map((fps) => {
                    const active = Math.abs(options.framesPerSecond - fps) < 0.001;
                    return (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onUpdateOptions({ framesPerSecond: fps })}
                        className={`rounded-md border px-2 py-1 font-mono text-xs transition-colors cursor-pointer ${
                          active
                            ? "border-primary bg-primary/15 text-foreground"
                            : "border-border bg-surface text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {fps}x
                      </button>
                    );
                  })}
                  <Input
                    id="custom-fps-input"
                    type="number"
                    min={0.1}
                    max={60}
                    step={0.5}
                    aria-label="Custom FPS"
                    value={options.framesPerSecond}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        onUpdateOptions({
                          framesPerSecond: Math.max(0.1, Math.min(60, val)),
                        });
                      }
                    }}
                    className="h-7 w-20 px-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="range-start-sec">Start (s)</Label>
                  <Input
                    id="range-start-sec"
                    type="number"
                    min={0}
                    max={Math.max(0, duration)}
                    step={0.1}
                    value={options.startSec}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        onUpdateOptions({ startSec: Math.max(0, val) });
                      }
                    }}
                    className="h-8 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="range-end-sec">End (s)</Label>
                  <Input
                    id="range-end-sec"
                    type="number"
                    min={0}
                    max={Math.max(0, duration || 3600)}
                    step={0.1}
                    value={options.endSec}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        onUpdateOptions({ endSec: Math.max(0, val) });
                      }
                    }}
                    className="h-8 font-mono text-xs"
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="single-timestamp-input">Target Timestamp (seconds)</Label>
                <span className="font-mono text-xs text-muted-foreground">
                  / {duration.toFixed(2)}s
                </span>
              </div>
              <Input
                id="single-timestamp-input"
                type="number"
                min={0}
                max={Math.max(0, duration || 3600)}
                step={0.04}
                value={options.currentTimestampSec}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    onUpdateOptions({ currentTimestampSec: Math.max(0, val) });
                  }
                }}
                className="h-8 font-mono text-xs"
              />
            </div>
          )}
        </CollapsibleSection>

        {/* Section 2: Aspect Ratio, Reframe & Size */}
        <CollapsibleSection
          title="2. Frame Size & Reframe"
          subtitle="Presets for square, banner, vertical & custom"
          icon={Crop}
          open={sizingOpen}
          onToggle={() => setSizingOpen((v) => !v)}
          badge={geometryBadge}
        >
          <div className="space-y-1.5">
            <Label>Aspect Ratio Style</Label>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Aspect ratio presets">
              {FRAME_ASPECT_PRESETS.map((preset) => {
                const active = options.transform.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetSelect(preset.id)}
                    aria-pressed={active}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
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

          {options.transform.preset === "custom" ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="custom-frame-width">Width (px)</Label>
                <Input
                  id="custom-frame-width"
                  type="number"
                  min={16}
                  max={8192}
                  step={2}
                  value={options.transform.customWidth ?? 1080}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      onUpdateTransform({ customWidth: Math.max(16, Math.round(val)) });
                    }
                  }}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="custom-frame-height">Height (px)</Label>
                <Input
                  id="custom-frame-height"
                  type="number"
                  min={16}
                  max={8192}
                  step={2}
                  value={options.transform.customHeight ?? 1080}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      onUpdateTransform({ customHeight: Math.max(16, Math.round(val)) });
                    }
                  }}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>
          ) : null}

          {options.transform.preset !== "original" ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="fit-mode-select">Fit Mode</Label>
                <Select
                  id="fit-mode-select"
                  value={options.transform.fitMode}
                  onChange={(e) =>
                    onUpdateTransform({ fitMode: e.target.value as FrameFitMode })
                  }
                >
                  <option value="crop">Crop to Fill (Smart Reframe)</option>
                  <option value="contain">Fit Whole Frame (Letterbox / Pad)</option>
                  <option value="stretch">Stretch to Target Box</option>
                </Select>
              </div>

              {options.transform.fitMode === "crop" ? (
                <div className="space-y-2 rounded-lg border border-border bg-surface p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-foreground">
                      Crop Alignment
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdateTransform({ focusX: 0.5, focusY: 0.5 })}
                      className="text-[11px] text-primary hover:underline cursor-pointer"
                    >
                      Center
                    </button>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <Label htmlFor="crop-focus-x">Horizontal Focus</Label>
                      <span className="font-mono">{Math.round(options.transform.focusX * 100)}%</span>
                    </div>
                    <Slider
                      id="crop-focus-x"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(options.transform.focusX * 100)}
                      onValueChange={(v) => onUpdateTransform({ focusX: v / 100 })}
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-muted-foreground">
                      <Label htmlFor="crop-focus-y">Vertical Focus</Label>
                      <span className="font-mono">{Math.round(options.transform.focusY * 100)}%</span>
                    </div>
                    <Slider
                      id="crop-focus-y"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(options.transform.focusY * 100)}
                      onValueChange={(v) => onUpdateTransform({ focusY: v / 100 })}
                    />
                  </div>
                </div>
              ) : null}

              {options.transform.fitMode === "contain" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="pad-color-select">Padding Backdrop</Label>
                  <Select
                    id="pad-color-select"
                    value={options.transform.padColor ?? "transparent"}
                    onChange={(e) => onUpdateTransform({ padColor: e.target.value })}
                  >
                    <option value="transparent">Transparent (PNG / WebP / AVIF)</option>
                    <option value="#000000">Pure Black (#000000)</option>
                    <option value="#ffffff">Pure White (#FFFFFF)</option>
                  </Select>
                </div>
              ) : null}
            </>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="max-edge-select">Output Max Edge</Label>
            <Select
              id="max-edge-select"
              value={options.transform.maxEdgePx === null ? "native" : String(options.transform.maxEdgePx)}
              onChange={(e) => {
                const raw = e.target.value;
                onUpdateTransform({
                  maxEdgePx: raw === "native" ? null : Number(raw),
                });
              }}
            >
              <option value="native">Full Source Resolution</option>
              <option value="2160">2160 px (4K Max Edge)</option>
              <option value="1080">1080 px (Full HD)</option>
              <option value="720">720 px (HD Web)</option>
              <option value="512">512 px (Compact Thumbnail)</option>
            </Select>
          </div>

          {videoMeta && targetGeometry ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px]">
              <span className="text-muted-foreground">Export Resolution</span>
              <span className="font-mono text-foreground">
                {videoMeta.width}×{videoMeta.height} →{" "}
                <strong className="text-primary">
                  {targetGeometry.outputWidth}×{targetGeometry.outputHeight}
                </strong>
              </span>
            </div>
          ) : null}
        </CollapsibleSection>

        {/* Section 3: Format & Quality */}
        <CollapsibleSection
          title="3. Output Format & Quality"
          subtitle="Encoded locally with @jsquash codecs"
          icon={ImageIcon}
          open={formatOpen}
          onToggle={() => setFormatOpen((v) => !v)}
          badge={`${options.outputFormat.toUpperCase()} • ${
            isPngLossless || (canToggleLossless && options.lossless)
              ? "Lossless"
              : `${options.quality}%`
          }`}
        >
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Output image format">
            {IMAGE_FORMAT_OPTIONS.map((fmt) => {
              const active = options.outputFormat === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() =>
                    onUpdateOptions({
                      outputFormat: fmt.id,
                      lossless: fmt.id === "png" ? true : false,
                    })
                  }
                  aria-pressed={active}
                  className={`rounded-lg border px-2 py-1.5 text-center transition-colors cursor-pointer ${
                    active
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-border bg-surface text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className="block text-xs font-semibold">{fmt.label}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {fmt.hint}
                  </span>
                </button>
              );
            })}
          </div>

          {canToggleLossless ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2">
              <div>
                <p className="text-xs font-medium text-foreground">Lossless Encoding</p>
                <p className="text-[11px] text-muted-foreground">
                  {isPngLossless ? "PNG is always lossless" : "Pixel-exact WebP output"}
                </p>
              </div>
              <Switch
                checked={isPngLossless || options.lossless}
                disabled={isPngLossless}
                onCheckedChange={(checked) => onUpdateOptions({ lossless: checked })}
                aria-label="Lossless image encoding"
              />
            </div>
          ) : null}

          {showQualitySlider ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {QUALITY_PRESETS.map((qp) => {
                  const active = !options.lossless && options.quality === qp.quality;
                  return (
                    <button
                      key={qp.id}
                      type="button"
                      onClick={() =>
                        onUpdateOptions({ quality: qp.quality, lossless: qp.lossless })
                      }
                      className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary/15 text-foreground"
                          : "border-border bg-surface text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {qp.label} ({qp.quality}%)
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label htmlFor="frame-quality-slider">Image Quality</Label>
                  <span className="font-mono text-xs text-primary">{options.quality}%</span>
                </div>
                <Slider
                  id="frame-quality-slider"
                  min={10}
                  max={100}
                  step={1}
                  value={options.quality}
                  onValueChange={(v) => onUpdateOptions({ quality: v, lossless: false })}
                />
              </div>
            </div>
          ) : null}
        </CollapsibleSection>

        {/* Extraction Action & Live Progress */}
        {status === "extracting" ? (
          <div className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                Extracting...
              </span>
              <span className="font-mono text-primary">{progress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full bg-primary transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            {statusMessage ? (
              <p className="truncate text-[11px] text-muted-foreground">{statusMessage}</p>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={onCancel}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel Extraction
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={!videoMeta || isBusy || estimatedFrameCount === 0}
            onClick={onExtract}
          >
            {options.cadenceMode === "single-frame"
              ? `Extract Frame (${options.currentTimestampSec.toFixed(2)}s)`
              : `Extract ${estimatedFrameCount} Frame${estimatedFrameCount === 1 ? "" : "s"}`}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
