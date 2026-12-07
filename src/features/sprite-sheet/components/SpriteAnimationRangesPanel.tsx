"use client";

import * as React from "react";
import {
  Check,
  Code2,
  Copy,
  Film,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  ComputedSpriteSheetLayout,
  SpriteAnimationRange,
} from "@/lib/media/spriteSheet";

export interface SpriteAnimationRangesPanelProps {
  frameCount: number;
  animations: SpriteAnimationRange[];
  layout: ComputedSpriteSheetLayout;
  atlasJsonPreview: string;
  activePreviewAnimId: string | null;
  onSelectPreviewAnimId: (id: string | null) => void;
  onAddRange: () => void;
  onUpdateRange: (id: string, patch: Partial<SpriteAnimationRange>) => void;
  onRemoveRange: (id: string) => void;
  onResetFromBatches: () => void;
}

export function SpriteAnimationRangesPanel({
  frameCount,
  animations,
  layout,
  atlasJsonPreview,
  activePreviewAnimId,
  onSelectPreviewAnimId,
  onAddRange,
  onUpdateRange,
  onRemoveRange,
  onResetFromBatches,
}: SpriteAnimationRangesPanelProps) {
  const [showJsonPreview, setShowJsonPreview] = React.useState(false);
  const [copiedJson, setCopiedJson] = React.useState(false);

  if (frameCount === 0) return null;

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(atlasJsonPreview);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  return (
    <section
      className="space-y-3 rounded-2xl border border-border bg-surface p-4"
      aria-label="Animation clips and JSON frame ranges"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Film className="h-4 w-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">
            Animation Clips &amp; JSON Ranges
          </h2>
          <Badge variant="neutral" className="font-mono">
            {animations.length}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onResetFromBatches}
            title="Re-detect clips from animation batches"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Auto-Detect</span>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onAddRange}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Animation Range</span>
          </Button>
          <Button
            type="button"
            variant={showJsonPreview ? "default" : "secondary"}
            size="sm"
            onClick={() => setShowJsonPreview((v) => !v)}
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showJsonPreview ? "Hide JSON" : "View JSON"}</span>
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Define frame ranges (1-based) per animation sequence so exported Atlas JSON maps exact
        frame keys and rows for your game engine or app.
      </p>

      <div className="space-y-2">
        {animations.map((anim) => {
          const safeStart0 = Math.max(0, Math.min(frameCount - 1, anim.startFrame));
          const safeEnd0 = Math.max(safeStart0, Math.min(frameCount - 1, anim.endFrame));
          const startPlacement = layout.placements[safeStart0];
          const endPlacement = layout.placements[safeEnd0];
          const spanCount = safeEnd0 - safeStart0 + 1;
          const isPreviewActive = activePreviewAnimId === anim.id;

          return (
            <div
              key={anim.id}
              className={`grid items-end gap-2 rounded-xl border p-2.5 sm:grid-cols-[1.2fr_0.75fr_0.75fr_0.65fr_auto] ${
                isPreviewActive
                  ? "border-primary bg-primary/5"
                  : "border-border bg-surface-elevated/35"
              }`}
            >
              <div className="space-y-1">
                <Label htmlFor={`anim-name-${anim.id}`} className="text-[11px]">
                  Animation Name
                </Label>
                <Input
                  id={`anim-name-${anim.id}`}
                  value={anim.name}
                  onChange={(e) => onUpdateRange(anim.id, { name: e.target.value })}
                  className="h-7 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor={`anim-start-${anim.id}`} className="text-[11px]">
                  From Frame
                </Label>
                <Input
                  id={`anim-start-${anim.id}`}
                  type="number"
                  min={1}
                  max={frameCount}
                  value={safeStart0 + 1}
                  onChange={(e) => {
                    const f1 = Math.max(1, Math.min(frameCount, Number(e.target.value) || 1));
                    const s0 = f1 - 1;
                    onUpdateRange(anim.id, {
                      startFrame: s0,
                      endFrame: Math.max(s0, safeEnd0),
                    });
                  }}
                  className="h-7 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor={`anim-end-${anim.id}`} className="text-[11px]">
                  To Frame
                </Label>
                <Input
                  id={`anim-end-${anim.id}`}
                  type="number"
                  min={1}
                  max={frameCount}
                  value={safeEnd0 + 1}
                  onChange={(e) => {
                    const f1 = Math.max(1, Math.min(frameCount, Number(e.target.value) || 1));
                    const e0 = f1 - 1;
                    onUpdateRange(anim.id, {
                      startFrame: Math.min(safeStart0, e0),
                      endFrame: e0,
                    });
                  }}
                  className="h-7 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor={`anim-fps-${anim.id}`} className="text-[11px]">
                  FPS
                </Label>
                <Input
                  id={`anim-fps-${anim.id}`}
                  type="number"
                  min={1}
                  max={60}
                  value={anim.fps ?? 12}
                  onChange={(e) =>
                    onUpdateRange(anim.id, {
                      fps: Math.max(1, Math.min(60, Number(e.target.value) || 12)),
                    })
                  }
                  className="h-7 font-mono text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-1.5 sm:justify-end">
                <Badge variant="neutral" className="font-mono text-[10px]">
                  {spanCount}f
                  {startPlacement && endPlacement
                    ? ` · r${startPlacement.row + 1}${
                        endPlacement.row !== startPlacement.row
                          ? `–${endPlacement.row + 1}`
                          : ""
                      }`
                    : ""}
                </Badge>
                <Button
                  type="button"
                  variant={isPreviewActive ? "default" : "outline"}
                  size="sm"
                  onClick={() =>
                    onSelectPreviewAnimId(isPreviewActive ? null : anim.id)
                  }
                  title="Loop only this animation range in preview"
                  aria-label={`Preview ${anim.name}`}
                >
                  <Play className="h-3 w-3" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (isPreviewActive) onSelectPreviewAnimId(null);
                    onRemoveRange(anim.id);
                  }}
                  disabled={animations.length <= 1}
                  aria-label={`Delete animation ${anim.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {showJsonPreview ? (
        <div className="space-y-2 rounded-xl border border-border bg-zinc-950 p-3 text-zinc-100">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-zinc-400">
              Exported Atlas JSON Preview (includes `animations` ranges &amp; `frames`)
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void handleCopyJson();
              }}
            >
              {copiedJson ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" aria-hidden="true" />
                  <span>Copy JSON</span>
                </>
              )}
            </Button>
          </div>
          <pre className="max-h-56 overflow-auto font-mono text-[11px] leading-relaxed text-emerald-200">
            {atlasJsonPreview}
          </pre>
        </div>
      ) : null}
    </section>
  );
}
