"use client";

import { Eraser, SlidersHorizontal, Sparkles } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type {
  BackgroundFillMode,
  ImageJobOptions,
  ImageOperationMode,
  ImagePreset,
  ImageResizeMode,
  ImageTargetFormat,
} from "@/features/images/types";

export interface ImageSettingsPanelProps {
  options: ImageJobOptions;
  fileCount: number;
  hasActiveJobs: boolean;
  onUpdate: (patch: Partial<ImageJobOptions>) => void;
  onApplyPreset: (preset: ImagePreset) => void;
  onProcess: () => void;
}

export function ImageSettingsPanel({
  options,
  fileCount,
  hasActiveJobs,
  onUpdate,
  onApplyPreset,
  onProcess,
}: ImageSettingsPanelProps) {
  const isPng = options.targetFormat === "png";
  const qualityDisabled = isPng || options.lossless;

  return (
    <Card className="sticky top-20">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Batch Output Settings</span>
        </CardTitle>
        <CardDescription>
          Applies to all queued images in this session
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Operation Mode */}
        <div className="space-y-2">
          <Label>Workflow</Label>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-surface-elevated p-1">
            {(
              [
                { id: "convert", label: "Convert & Optimize", icon: Sparkles },
                { id: "remove-bg", label: "Remove BG", icon: Eraser },
              ] as Array<{ id: ImageOperationMode; label: string; icon: typeof Sparkles }>
            ).map((item) => {
              const Icon = item.icon;
              const active = options.mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onUpdate({
                      mode: item.id,
                      targetFormat:
                        item.id === "remove-bg" && options.targetFormat === "jpeg"
                          ? "png"
                          : options.targetFormat,
                    });
                  }}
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
              Automatic multi-strategy AI background removal runs 100% locally in your browser via
              WebGPU/WASM (Apache-2.0 weights cached after first run).
            </span>
          </Alert>
        ) : null}

        {/* Target Format */}
        <div className="space-y-1.5">
          <Label htmlFor="target-format">Output Format</Label>
          <Select
            id="target-format"
            value={options.targetFormat}
            onChange={(e) => onUpdate({ targetFormat: e.target.value as ImageTargetFormat })}
          >
            <option value="webp">WebP (Recommended • Best web ratio)</option>
            <option value="avif">AVIF (Next-gen smallest size)</option>
            <option value="png">PNG (Lossless + Alpha)</option>
            <option value="jpeg">JPEG (MozJPEG • Universal)</option>
          </Select>
        </div>

        {/* Compression Presets & Quality */}
        {!isPng ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Quality Preset</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "balanced", label: "Balanced" },
                    { id: "smallest", label: "Smallest" },
                    { id: "high-quality", label: "High Quality" },
                    { id: "lossless", label: "Lossless" },
                  ] as Array<{ id: ImagePreset; label: string }>
                ).map((preset) => (
                  <Button
                    key={preset.id}
                    size="sm"
                    variant={options.preset === preset.id ? "default" : "outline"}
                    onClick={() => onApplyPreset(preset.id)}
                    disabled={preset.id === "lossless" && options.targetFormat === "jpeg"}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="quality-slider">Quality</Label>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {options.lossless ? "Lossless" : `${options.quality}%`}
                </span>
              </div>
              <Slider
                id="quality-slider"
                min={10}
                max={100}
                value={options.quality}
                disabled={qualityDisabled}
                onValueChange={(val) => onUpdate({ quality: val, lossless: false })}
              />
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            PNG uses lossless compression with full alpha transparency preservation.
          </p>
        )}

        {/* Background Fill (when remove-bg) */}
        {options.mode === "remove-bg" ? (
          <div className="space-y-2 border-t border-border pt-4">
            <Label htmlFor="bg-fill-mode">Cutout Backdrop</Label>
            <Select
              id="bg-fill-mode"
              value={options.backgroundFill}
              onChange={(e) =>
                onUpdate({ backgroundFill: e.target.value as BackgroundFillMode })
              }
            >
              <option value="transparent">Transparent (PNG / WebP / AVIF)</option>
              <option value="solid">Solid Color Fill</option>
            </Select>
            {options.backgroundFill === "solid" ? (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="color"
                  aria-label="Backdrop color"
                  value={options.backgroundColor}
                  onChange={(e) => onUpdate({ backgroundColor: e.target.value })}
                  className="h-9 w-11 cursor-pointer rounded-md border border-border bg-surface p-0.5"
                />
                <Input
                  aria-label="Backdrop hex color"
                  value={options.backgroundColor}
                  onChange={(e) => onUpdate({ backgroundColor: e.target.value })}
                  className="font-mono text-xs"
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Resize Controls */}
        <div className="space-y-3 border-t border-border pt-4">
          <div className="space-y-1.5">
            <Label htmlFor="resize-mode">Resize</Label>
            <Select
              id="resize-mode"
              value={options.resizeMode}
              onChange={(e) => onUpdate({ resizeMode: e.target.value as ImageResizeMode })}
            >
              <option value="original">Keep original dimensions</option>
              <option value="percentage">Scale by percentage</option>
              <option value="dimensions">Custom max width / height</option>
            </Select>
          </div>

          {options.resizeMode === "percentage" ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="scale-pct">Scale</Label>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {options.percentage}%
                </span>
              </div>
              <Slider
                id="scale-pct"
                min={10}
                max={200}
                step={5}
                value={options.percentage}
                onValueChange={(val) => onUpdate({ percentage: val })}
              />
            </div>
          ) : null}

          {options.resizeMode === "dimensions" ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="resize-width">Max Width (px)</Label>
                  <Input
                    id="resize-width"
                    type="number"
                    min={1}
                    max={16384}
                    placeholder="Auto"
                    value={options.width ?? ""}
                    onChange={(e) =>
                      onUpdate({
                        width: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="resize-height">Max Height (px)</Label>
                  <Input
                    id="resize-height"
                    type="number"
                    min={1}
                    max={16384}
                    placeholder="Auto"
                    value={options.height ?? ""}
                    onChange={(e) =>
                      onUpdate({
                        height: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <Label htmlFor="lock-aspect">Lock aspect ratio</Label>
                <Switch
                  id="lock-aspect"
                  checked={options.keepAspectRatio}
                  onCheckedChange={(checked) => onUpdate({ keepAspectRatio: checked })}
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <Label htmlFor="prevent-upscale">Prevent upscaling</Label>
                <Switch
                  id="prevent-upscale"
                  checked={options.preventUpscale}
                  onCheckedChange={(checked) => onUpdate({ preventUpscale: checked })}
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* Primary Action */}
        <Button
          size="lg"
          className="w-full"
          disabled={fileCount === 0 || hasActiveJobs}
          onClick={onProcess}
        >
          {hasActiveJobs
            ? "Processing..."
            : options.mode === "remove-bg"
              ? `Remove Background (${fileCount})`
              : `Convert ${fileCount > 0 ? fileCount : ""} ${fileCount === 1 ? "Image" : "Images"}`}
        </Button>
      </CardContent>
    </Card>
  );
}
