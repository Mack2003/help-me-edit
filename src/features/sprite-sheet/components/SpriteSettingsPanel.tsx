"use client";

import { Archive, Code2, Download, FileJson, Grid, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { EncodableImageFormat } from "@/lib/media/imageEncoder";
import type {
  ComputedSpriteSheetLayout,
  SpriteAlignment,
  SpriteCellFitMode,
  SpriteLayoutMode,
  SpriteSheetConfig,
} from "@/lib/media/spriteSheet";
import { formatFileSizeKbMb } from "@/lib/utilities/format";
import type { SpriteExportEstimate } from "../hooks/useSpriteSheet";

export interface SpriteSettingsPanelProps {
  config: SpriteSheetConfig;
  layout: ComputedSpriteSheetLayout;
  frameCount: number;
  sheetName: string;
  isExporting: boolean;
  exportEstimate: SpriteExportEstimate;
  isSizeCalculationSuspended?: boolean;
  onUpdateConfig: (patch: Partial<SpriteSheetConfig>) => void;
  onChangeSheetName: (name: string) => void;
  onDownloadSheet: () => void;
  onDownloadAtlas: () => void;
  onDownloadCss: () => void;
  onDownloadZip: () => void;
  sticky?: boolean;
}

const ALIGNMENTS: Array<{ id: SpriteAlignment; symbol: string }> = [
  { id: "top-left", symbol: "↖" },
  { id: "top-center", symbol: "↑" },
  { id: "top-right", symbol: "↗" },
  { id: "middle-left", symbol: "←" },
  { id: "center", symbol: "•" },
  { id: "middle-right", symbol: "→" },
  { id: "bottom-left", symbol: "↙" },
  { id: "bottom-center", symbol: "↓" },
  { id: "bottom-right", symbol: "↘" },
];

export function SpriteSettingsPanel({
  config,
  layout,
  frameCount,
  sheetName,
  isExporting,
  exportEstimate,
  isSizeCalculationSuspended = false,
  onUpdateConfig,
  onChangeSheetName,
  onDownloadSheet,
  onDownloadAtlas,
  onDownloadCss,
  onDownloadZip,
  sticky = true,
}: SpriteSettingsPanelProps) {
  const isCalculatingSize = exportEstimate.isCalculating || isSizeCalculationSuspended;
  const isSheetDownloadDisabled = frameCount === 0 || isExporting || isCalculatingSize;
  return (
    <Card className={sticky ? "lg:sticky lg:top-20" : undefined}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Grid className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Sheet Layout &amp; Export</span>
        </CardTitle>
        <CardDescription>
          Custom dimensions, tile sizing, alignment &amp; multi-format export
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Layout Sizing Mode */}
        <div className="space-y-1.5">
          <Label htmlFor="sprite-layout-mode">Sheet Dimension Mode</Label>
          <Select
            id="sprite-layout-mode"
            value={config.layoutMode}
            onChange={(e) =>
              onUpdateConfig({ layoutMode: e.target.value as SpriteLayoutMode })
            }
          >
            <option value="auto-grid">Auto Grid (Balanced Square)</option>
            <option value="fixed-grid">Custom Columns &amp; Rows</option>
            <option value="exact-sheet-size">Exact Sheet Pixels (W × H)</option>
          </Select>
        </div>

        {config.layoutMode !== "auto-grid" ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="sprite-columns">Columns</Label>
              <Input
                id="sprite-columns"
                type="number"
                min={1}
                max={64}
                value={config.columns}
                onChange={(e) => {
                  const cols = Math.max(1, Math.min(64, Number(e.target.value) || 1));
                  const minNeeded = frameCount > 0 ? Math.max(1, Math.ceil(frameCount / cols)) : 1;
                  onUpdateConfig({
                    columns: cols,
                    ...(config.layoutMode === "fixed-grid" && frameCount > 0
                      ? { rows: Math.max(config.rows, minNeeded) }
                      : {}),
                  });
                }}
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sprite-rows">Rows</Label>
              <Input
                id="sprite-rows"
                type="number"
                min={1}
                max={64}
                value={config.rows}
                onChange={(e) =>
                  onUpdateConfig({
                    rows: Math.max(1, Math.min(64, Number(e.target.value) || 1)),
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>
        ) : null}

        {/* Exact Sheet Width x Height OR Individual Tile Size */}
        {config.layoutMode === "exact-sheet-size" ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="sheet-width-px">Sheet Width (px)</Label>
              <Input
                id="sheet-width-px"
                type="number"
                min={32}
                max={16384}
                step={8}
                value={config.sheetWidthPx}
                onChange={(e) =>
                  onUpdateConfig({
                    sheetWidthPx: Math.max(32, Math.min(16384, Number(e.target.value) || 512)),
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sheet-height-px">Sheet Height (px)</Label>
              <Input
                id="sheet-height-px"
                type="number"
                min={32}
                max={16384}
                step={8}
                value={config.sheetHeightPx}
                onChange={(e) =>
                  onUpdateConfig({
                    sheetHeightPx: Math.max(32, Math.min(16384, Number(e.target.value) || 512)),
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="cell-width-px">Tile Width (px)</Label>
              <Input
                id="cell-width-px"
                type="number"
                min={0}
                max={4096}
                placeholder={`Auto (${layout.cellWidth})`}
                value={config.cellWidthPx ?? ""}
                onChange={(e) =>
                  onUpdateConfig({
                    cellWidthPx:
                      e.target.value && Number(e.target.value) > 0
                        ? Math.round(Number(e.target.value))
                        : null,
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cell-height-px">Tile Height (px)</Label>
              <Input
                id="cell-height-px"
                type="number"
                min={0}
                max={4096}
                placeholder={`Auto (${layout.cellHeight})`}
                value={config.cellHeightPx ?? ""}
                onChange={(e) =>
                  onUpdateConfig({
                    cellHeightPx:
                      e.target.value && Number(e.target.value) > 0
                        ? Math.round(Number(e.target.value))
                        : null,
                  })
                }
                className="h-8 font-mono text-xs"
              />
            </div>
          </div>
        )}

        {/* Spacing & Padding */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="sprite-spacing-px">Gap Spacing (px)</Label>
            <Input
              id="sprite-spacing-px"
              type="number"
              min={0}
              max={128}
              value={config.spacingPx}
              onChange={(e) =>
                onUpdateConfig({
                  spacingPx: Math.max(0, Math.min(128, Number(e.target.value) || 0)),
                })
              }
              className="h-8 font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sprite-padding-px">Border Padding (px)</Label>
            <Input
              id="sprite-padding-px"
              type="number"
              min={0}
              max={128}
              value={config.paddingPx}
              onChange={(e) =>
                onUpdateConfig({
                  paddingPx: Math.max(0, Math.min(128, Number(e.target.value) || 0)),
                })
              }
              className="h-8 font-mono text-xs"
            />
          </div>
        </div>

        {/* Fit & 9-Point Cell Alignment */}
        <div className="grid grid-cols-[1fr_auto] items-start gap-3 border-t border-border pt-3">
          <div className="space-y-2">
            <div className="space-y-1">
              <Label htmlFor="sprite-fit-mode">Fit Inside Tile</Label>
              <Select
                id="sprite-fit-mode"
                value={config.fitMode}
                onChange={(e) =>
                  onUpdateConfig({ fitMode: e.target.value as SpriteCellFitMode })
                }
              >
                <option value="contain">Contain (Keep Ratio)</option>
                <option value="cover">Cover (Fill Tile)</option>
                <option value="center">Exact Pixels (Unscaled)</option>
                <option value="stretch">Stretch to Tile</option>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="sprite-bg-select">Sheet Background</Label>
              <Select
                id="sprite-bg-select"
                value={config.backgroundHex}
                onChange={(e) => onUpdateConfig({ backgroundHex: e.target.value })}
              >
                <option value="transparent">Transparent Alpha</option>
                <option value="#000000">Solid Black (#000000)</option>
                <option value="#ffffff">Solid White (#FFFFFF)</option>
                <option value="#1e293b">Dark Slate (#1E293B)</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label>Cell Anchor</Label>
            <div
              className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface-elevated p-1"
              role="group"
              aria-label="Cell alignment anchor"
            >
              {ALIGNMENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onUpdateConfig({ alignment: a.id })}
                  title={a.id}
                  aria-pressed={config.alignment === a.id}
                  className={`flex h-6 w-6 items-center justify-center rounded text-xs cursor-pointer ${
                    config.alignment === a.id
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-surface"
                  }`}
                >
                  {a.symbol}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Pixel Crispness & Auto-Trim Transparent Margins */}
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label htmlFor="align-animations-row-toggle">Start Each Clip on New Row</Label>
              <p className="text-[10px] text-muted-foreground">
                Keep each animation batch on dedicated row(s)
              </p>
            </div>
            <Switch
              id="align-animations-row-toggle"
              checked={Boolean(config.alignAnimationsToNewRows)}
              onCheckedChange={(v) => onUpdateConfig({ alignAnimationsToNewRows: v })}
            />
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="trim-transparent-toggle">Trim Transparent Margins</Label>
            <Switch
              id="trim-transparent-toggle"
              checked={config.trimTransparent}
              onCheckedChange={(v) => onUpdateConfig({ trimTransparent: v })}
            />
          </div>
          <div className="flex items-center justify-between">
            <Label htmlFor="pixelated-toggle">Pixel-Art Crisp (Nearest)</Label>
            <Switch
              id="pixelated-toggle"
              checked={config.pixelated}
              onCheckedChange={(v) => onUpdateConfig({ pixelated: v })}
            />
          </div>
        </div>

        {/* Export Configuration */}
        <div className="space-y-2.5 border-t border-border pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Final Sheet Size</span>
            <Badge variant="primary" className="font-mono">
              {layout.sheetWidth}×{layout.sheetHeight} px
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="sprite-filename">Filename</Label>
              <Input
                id="sprite-filename"
                value={sheetName}
                onChange={(e) => onChangeSheetName(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sprite-export-format">Image Format</Label>
              <Select
                id="sprite-export-format"
                value={config.outputFormat}
                onChange={(e) => {
                  const fmt = e.target.value as EncodableImageFormat;
                  onUpdateConfig({
                    outputFormat: fmt,
                    lossless: fmt === "png",
                  });
                }}
              >
                <option value="webp">WebP (Default · Alpha + Small)</option>
                <option value="png">PNG (Lossless Alpha)</option>
                <option value="avif">AVIF (Next-Gen Alpha)</option>
                <option value="jpeg">JPEG (Opaque)</option>
              </Select>
            </div>
          </div>

          {config.outputFormat !== "png" ? (
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <Label htmlFor="sprite-quality">Export Quality</Label>
                <span className="font-mono text-primary">{config.quality}%</span>
              </div>
              <Slider
                id="sprite-quality"
                min={10}
                max={100}
                step={1}
                value={config.quality}
                onValueChange={(v) => onUpdateConfig({ quality: v, lossless: false })}
              />
            </div>
          ) : null}

          {frameCount > 0 ? (
            isSizeCalculationSuspended ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 rounded-lg border border-border bg-surface-elevated/60 px-3 py-2 text-xs text-muted-foreground"
              >
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
                <span>Waiting for Auto Pipeline before calculating file size...</span>
              </div>
            ) : exportEstimate.isCalculating ? (
              <div
                role="status"
                aria-live="polite"
                aria-label="Calculating sprite sheet file size"
                className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/8 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                    <Loader2
                      className="h-3.5 w-3.5 shrink-0 animate-spin text-primary"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {exportEstimate.stageLabel || "Calculating file size..."}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-primary">
                    {exportEstimate.progress}%
                  </span>
                </div>
                <Progress
                  value={exportEstimate.progress}
                  label="Calculating sprite sheet output file size"
                />
              </div>
            ) : exportEstimate.sheetBytes !== null ? (
              <div
                aria-live="polite"
                aria-label="Downloadable sprite sheet file size"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-elevated/70 px-3 py-2 text-xs"
              >
                <span className="text-muted-foreground">
                  {config.outputFormat.toUpperCase()} Size:{" "}
                  <strong className="font-mono tabular-nums text-foreground">
                    {formatFileSizeKbMb(exportEstimate.sheetBytes)}
                  </strong>
                </span>
                {exportEstimate.zipBytes !== null ? (
                  <span className="text-muted-foreground">
                    ZIP Total:{" "}
                    <strong className="font-mono tabular-nums text-foreground">
                      {formatFileSizeKbMb(exportEstimate.zipBytes)}
                    </strong>
                  </span>
                ) : null}
              </div>
            ) : exportEstimate.error ? (
              <p className="text-[11px] text-amber-500">{exportEstimate.error}</p>
            ) : null
          ) : null}

          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={isSheetDownloadDisabled}
            onClick={onDownloadSheet}
          >
            {isExporting || isCalculatingSize ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Download Sprite Sheet ({config.outputFormat.toUpperCase()})</span>
          </Button>

          <div className="grid grid-cols-3 gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={frameCount === 0}
              onClick={onDownloadAtlas}
              title={
                exportEstimate.jsonBytes !== null
                  ? `JSON Atlas (${formatFileSizeKbMb(exportEstimate.jsonBytes)})`
                  : "Download JSON Atlas"
              }
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              <span>JSON</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={frameCount === 0}
              onClick={onDownloadCss}
              title={
                exportEstimate.cssBytes !== null
                  ? `CSS Sprites (${formatFileSizeKbMb(exportEstimate.cssBytes)})`
                  : "Download CSS Map"
              }
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSS</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSheetDownloadDisabled}
              onClick={onDownloadZip}
              title={
                exportEstimate.zipBytes !== null
                  ? `Download ZIP bundle (${formatFileSizeKbMb(exportEstimate.zipBytes)})`
                  : "Download ZIP bundle"
              }
            >
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ZIP</span>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
