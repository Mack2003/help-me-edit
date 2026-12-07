"use client";

import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { VideoEligibilityReport } from "@/features/videos/types";
import { formatDuration } from "@/lib/utilities/format";

export interface VideoEligibilityCardProps {
  report: VideoEligibilityReport;
  onApply720p?: () => void;
}

export function VideoEligibilityCard({
  report,
  onApply720p,
}: VideoEligibilityCardProps) {
  const statusMeta =
    report.status === "eligible"
      ? {
          label: "Eligible for Background Removal & Transcoding",
          variant: "success" as const,
          Icon: CheckCircle2,
          borderClass: "border-success/30 bg-success/5",
        }
      : report.status === "warning"
        ? {
            label: "Eligible with Performance Advisories",
            variant: "warning" as const,
            Icon: AlertTriangle,
            borderClass: "border-warning/40 bg-warning/5",
          }
        : {
            label: "Blocked for Browser Background Removal",
            variant: "destructive" as const,
            Icon: ShieldAlert,
            borderClass: "border-destructive/40 bg-destructive/5",
          };

  const StatusIcon = statusMeta.Icon;

  return (
    <div className={`space-y-3 rounded-2xl border p-4 ${statusMeta.borderClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <StatusIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-foreground">{statusMeta.label}</span>
        </div>

        <Badge variant={statusMeta.variant}>
          GPU: {report.gpuBackend.toUpperCase()}
        </Badge>
      </div>

      <div className="flex flex-wrap gap-2 font-mono text-[11px] tabular-nums text-muted-foreground">
        {report.width > 0 && report.height > 0 ? (
          <span>
            {report.width}×{report.height}
          </span>
        ) : null}
        {report.durationSec > 0 ? <span>• {formatDuration(report.durationSec)}</span> : null}
        {report.estimatedFps ? <span>• ~{report.estimatedFps} fps</span> : null}
        {report.videoCodec ? <span>• Video: {report.videoCodec}</span> : null}
        <span>
          • Audio: {report.hasAudio ? report.audioCodec ?? "present" : "none"}
        </span>
      </div>

      <ul className="space-y-1 text-xs text-foreground">
        {report.reasons.map((reason) => (
          <li key={reason}>• {reason}</li>
        ))}
      </ul>

      {report.recommendations.length > 0 ? (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {report.recommendations.map((rec) => (
            <li key={rec}>Tip: {rec}</li>
          ))}
        </ul>
      ) : null}

      {report.suggestedDownscale720p && onApply720p ? (
        <div>
          <Button size="sm" variant="outline" onClick={onApply720p}>
            Apply 720p Downscale Preset
          </Button>
        </div>
      ) : null}
    </div>
  );
}
