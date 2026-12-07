"use client";

import { Eraser, Film, SlidersHorizontal } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type {
  ChromaKeyTargetColor,
  VideoBgRemovalControls,
  VideoProcessingPreference,
  VideoRemovalMethod,
} from "@/features/videos/background-removal/types/videoBg";
import type {
  VideoAudioMode,
  VideoBgStyle,
  VideoFpsOption,
  VideoJobOptions,
  VideoOperationMode,
  VideoQualityPreset,
  VideoResolutionPreset,
  VideoTargetFormat,
} from "@/features/videos/types";

export interface VideoSettingsPanelProps {
  options: VideoJobOptions;
  fileCount: number;
  hasActiveJobs: boolean;
  isAnalyzing: boolean;
  onUpdate: (patch: Partial<VideoJobOptions>) => void;
  onUpdateBgControls: (patch: Partial<VideoBgRemovalControls>) => void;
  onProcess: () => void;
}

export function VideoSettingsPanel({
  options,
  fileCount,
  hasActiveJobs,
  isAnalyzing,
  onUpdate,
  onUpdateBgControls,
  onProcess,
}: VideoSettingsPanelProps) {
  const transparentSelected =
    options.mode === "remove-bg" && options.bgStyle === "transparent";

  return (
    <Card className="sticky top-20">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Video Output Settings</span>
        </CardTitle>
        <CardDescription>
          Hardware WebCodecs + Mediabunny with FFmpeg fallback
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Workflow Mode */}
        <div className="space-y-2">
          <Label>Workflow</Label>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-surface-elevated p-1">
            {(
              [
                { id: "convert", label: "Convert & Resize", icon: Film },
                { id: "remove-bg", label: "Remove BG", icon: Eraser },
              ] as Array<{ id: VideoOperationMode; label: string; icon: typeof Film }>
            ).map((item) => {
              const Icon = item.icon;
              const active = options.mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdate({ mode: item.id })}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-surface text-foreground shadow-xs border border-border"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {options.mode === "remove-bg" ? (
          <Alert variant="info" className="text-xs leading-relaxed">
            <span>
              Runs foreground-protected AI segmentation + motion tracking &amp; edge matting locally
              via WebGPU/WASM &amp; WebCodecs. Audio tracks stay preserved unless muted.
            </span>
          </Alert>
        ) : null}

        {/* Container Format */}
        <div className="space-y-1.5">
          <Label htmlFor="video-format">Output Container</Label>
          <Select
            id="video-format"
            value={transparentSelected ? "webm" : options.targetFormat}
            disabled={transparentSelected}
            onChange={(e) => onUpdate({ targetFormat: e.target.value as VideoTargetFormat })}
          >
            <option value="mp4">MP4 (.mp4 • H.264/HEVC universal)</option>
            <option value="webm">WebM (.webm • VP9/AV1 + Alpha)</option>
            <option value="mkv">MKV (.mkv • Matroska)</option>
            <option value="mov">MOV (.mov • QuickTime)</option>
          </Select>
          {transparentSelected ? (
            <p className="text-[11px] text-muted-foreground">
              Transparent alpha background automatically outputs WebM (VP9).
            </p>
          ) : null}
        </div>

        {/* Compression Preset */}
        <div className="space-y-1.5">
          <Label htmlFor="video-quality">Compression Quality</Label>
          <Select
            id="video-quality"
            value={options.qualityPreset}
            onChange={(e) => onUpdate({ qualityPreset: e.target.value as VideoQualityPreset })}
          >
            <option value="compact">Compact (Smallest file size)</option>
            <option value="balanced">Balanced (Recommended)</option>
            <option value="high">High Quality</option>
            <option value="very-high">Very High Quality</option>
          </Select>
        </div>

        {/* Resolution & Even-Pixel Controls */}
        <div className="space-y-3 border-t border-border pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="video-resolution">Resolution</Label>
            <Select
              id="video-resolution"
              value={options.resolutionPreset}
              onChange={(e) =>
                onUpdate({ resolutionPreset: e.target.value as VideoResolutionPreset })
              }
            >
              <option value="original">Keep original resolution</option>
              <option value="1080p">1080p (Full HD)</option>
              <option value="720p">720p (HD • Recommended for AI)</option>
              <option value="480p">480p (SD • Fast &amp; light)</option>
              <option value="360p">360p (Compact preview)</option>
              <option value="custom">Custom even dimensions</option>
            </Select>
          </div>

          {options.resolutionPreset === "custom" ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="video-width">Width (px)</Label>
                  <Input
                    id="video-width"
                    type="number"
                    min={2}
                    step={2}
                    placeholder="Auto"
                    value={options.customWidth ?? ""}
                    onChange={(e) =>
                      onUpdate({
                        customWidth: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="video-height">Height (px)</Label>
                  <Input
                    id="video-height"
                    type="number"
                    min={2}
                    step={2}
                    placeholder="Auto"
                    value={options.customHeight ?? ""}
                    onChange={(e) =>
                      onUpdate({
                        customHeight: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <Label htmlFor="video-aspect">Lock aspect ratio</Label>
                <Switch
                  id="video-aspect"
                  checked={options.keepAspectRatio}
                  onCheckedChange={(checked) => onUpdate({ keepAspectRatio: checked })}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Dimensions automatically snap to even integers for encoder compatibility.
              </p>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <Label htmlFor="video-fps">Frame Rate</Label>
              <Select
                id="video-fps"
                value={String(options.fps)}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdate({
                    fps: val === "original" ? "original" : (Number(val) as VideoFpsOption),
                  });
                }}
              >
                <option value="original">Original</option>
                <option value="60">60 fps</option>
                <option value="30">30 fps</option>
                <option value="24">24 fps</option>
                <option value="15">15 fps</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="video-audio">Audio Track</Label>
              <Select
                id="video-audio"
                value={options.audioMode}
                onChange={(e) => onUpdate({ audioMode: e.target.value as VideoAudioMode })}
              >
                <option value="preserve">Preserve Audio</option>
                <option value="mute">Mute / Strip</option>
              </Select>
            </div>
          </div>
        </div>

        {/* Background Removal Controls & Replacement Style */}
        {options.mode === "remove-bg" ? (
          <div className="space-y-4 border-t border-border pt-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="video-removal-method">Removal Method</Label>
                <Select
                  id="video-removal-method"
                  value={options.bgControls.removalMethod}
                  onChange={(e) =>
                    onUpdateBgControls({
                      removalMethod: e.target.value as VideoRemovalMethod,
                    })
                  }
                >
                  <option value="auto">Auto (Recommended)</option>
                  <option value="ai">AI Segmentation</option>
                  <option value="chroma-key">Chroma Key</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="video-bg-quality">Tracking Quality</Label>
                <Select
                  id="video-bg-quality"
                  value={options.bgControls.qualityPreference}
                  onChange={(e) =>
                    onUpdateBgControls({
                      qualityPreference: e.target.value as VideoProcessingPreference,
                    })
                  }
                >
                  <option value="fast">Fast</option>
                  <option value="balanced">Balanced</option>
                  <option value="high-quality">High Quality</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="video-bg-style">Background Replacement</Label>
              <Select
                id="video-bg-style"
                value={options.bgStyle}
                onChange={(e) => onUpdate({ bgStyle: e.target.value as VideoBgStyle })}
              >
                <option value="transparent">Transparent Alpha (WebM VP9)</option>
                <option value="solid">Solid Color Backdrop</option>
                <option value="blur">Blurred Background</option>
              </Select>

              {options.bgStyle === "solid" ? (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="color"
                    aria-label="Video backdrop color"
                    value={options.bgColor}
                    onChange={(e) => onUpdate({ bgColor: e.target.value })}
                    className="h-9 w-11 cursor-pointer rounded-md border border-border bg-surface p-0.5"
                  />
                  <Input
                    aria-label="Video backdrop hex color"
                    value={options.bgColor}
                    onChange={(e) => onUpdate({ bgColor: e.target.value })}
                    className="font-mono text-xs"
                  />
                </div>
              ) : null}
            </div>

            {options.bgControls.removalMethod !== "ai" ? (
              <div className="space-y-2.5 rounded-xl border border-border bg-surface-elevated p-3">
                <div className="space-y-1.5">
                  <Label htmlFor="chroma-color-target">Chroma Key Backdrop Color</Label>
                  <Select
                    id="chroma-color-target"
                    value={options.bgControls.chromaColorMode}
                    onChange={(e) =>
                      onUpdateBgControls({
                        chromaColorMode: e.target.value as ChromaKeyTargetColor,
                      })
                    }
                  >
                    <option value="auto">Auto Detected Screen</option>
                    <option value="green">Green Screen</option>
                    <option value="blue">Blue Screen</option>
                    <option value="custom">Custom Color</option>
                  </Select>
                  {options.bgControls.chromaColorMode === "custom" ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="color"
                        aria-label="Chroma key custom color"
                        value={options.bgControls.chromaCustomHex}
                        onChange={(e) =>
                          onUpdateBgControls({ chromaCustomHex: e.target.value })
                        }
                        className="h-8 w-10 cursor-pointer rounded border border-border bg-surface p-0.5"
                      />
                      <Input
                        aria-label="Chroma key hex value"
                        value={options.bgControls.chromaCustomHex}
                        onChange={(e) =>
                          onUpdateBgControls({ chromaCustomHex: e.target.value })
                        }
                        className="font-mono text-xs"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <Label htmlFor="chroma-tolerance">Color Tolerance</Label>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {options.bgControls.chromaTolerance}
                    </span>
                  </div>
                  <Slider
                    id="chroma-tolerance"
                    min={5}
                    max={95}
                    value={options.bgControls.chromaTolerance}
                    onValueChange={(val) => onUpdateBgControls({ chromaTolerance: val })}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <Label htmlFor="chroma-softness">Edge Softness</Label>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {options.bgControls.chromaSoftness}
                    </span>
                  </div>
                  <Slider
                    id="chroma-softness"
                    min={5}
                    max={90}
                    value={options.bgControls.chromaSoftness}
                    onValueChange={(val) => onUpdateBgControls({ chromaSoftness: val })}
                  />
                </div>
              </div>
            ) : null}

            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <Label htmlFor="edge-refinement">Edge Refinement</Label>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {options.bgControls.edgeRefinement}%
                  </span>
                </div>
                <Slider
                  id="edge-refinement"
                  min={0}
                  max={100}
                  value={options.bgControls.edgeRefinement}
                  onValueChange={(val) => onUpdateBgControls({ edgeRefinement: val })}
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <Label htmlFor="edge-feathering">Edge Feathering</Label>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {options.bgControls.edgeFeathering}%
                  </span>
                </div>
                <Slider
                  id="edge-feathering"
                  min={0}
                  max={100}
                  value={options.bgControls.edgeFeathering}
                  onValueChange={(val) => onUpdateBgControls({ edgeFeathering: val })}
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <Label htmlFor="spill-suppression">Green / Blue Spill Suppression</Label>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {options.bgControls.spillSuppression}%
                  </span>
                </div>
                <Slider
                  id="spill-suppression"
                  min={0}
                  max={100}
                  value={options.bgControls.spillSuppression}
                  onValueChange={(val) => onUpdateBgControls({ spillSuppression: val })}
                />
              </div>
            </div>
          </div>
        ) : null}

        <Button
          size="lg"
          className="w-full"
          disabled={fileCount === 0 || hasActiveJobs || isAnalyzing}
          onClick={onProcess}
        >
          {isAnalyzing
            ? "Analyzing Video..."
            : hasActiveJobs
              ? "Processing Video..."
              : options.mode === "remove-bg"
                ? `Remove Background (${fileCount})`
                : `Convert ${fileCount > 0 ? fileCount : ""} ${fileCount === 1 ? "Video" : "Videos"}`}
        </Button>
      </CardContent>
    </Card>
  );
}
