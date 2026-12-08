"use client";

import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  FileAudio,
  FileImage,
  FileVideo,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { MediaMetadataPill } from "@/components/media/MediaMetadataPill";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatFileSizeKbMb, formatSizeDelta } from "@/lib/utilities/format";
import type { JobStatus, MediaJob, MediaKind } from "@/types/media";

export interface QueueItemCardProps {
  job: MediaJob;
  onCancel?: (id: string) => void;
  onRetry?: (id: string) => void;
  onRemove?: (id: string) => void;
  onDownload?: (job: MediaJob) => void;
}

const STATUS_META: Record<
  JobStatus,
  { label: string; variant: BadgeVariant; icon: typeof Clock }
> = {
  queued: { label: "Queued", variant: "neutral", icon: Clock },
  validating: { label: "Validating", variant: "neutral", icon: Loader2 },
  "loading-engine": { label: "Loading engine", variant: "primary", icon: Loader2 },
  processing: { label: "Processing", variant: "primary", icon: Loader2 },
  completed: { label: "Completed", variant: "success", icon: CheckCircle2 },
  failed: { label: "Failed", variant: "destructive", icon: AlertCircle },
  cancelled: { label: "Cancelled", variant: "warning", icon: Ban },
};

function KindIcon({ kind }: { kind: MediaKind }) {
  if (kind === "image") return <FileImage className="h-4 w-4 text-primary" aria-hidden="true" />;
  if (kind === "video") return <FileVideo className="h-4 w-4 text-primary" aria-hidden="true" />;
  return <FileAudio className="h-4 w-4 text-primary" aria-hidden="true" />;
}

export function QueueItemCard({
  job,
  onCancel,
  onRetry,
  onRemove,
  onDownload,
}: QueueItemCardProps) {
  const statusMeta = STATUS_META[job.status];
  const StatusIcon = statusMeta.icon;
  const isActive =
    job.status === "validating" ||
    job.status === "loading-engine" ||
    job.status === "processing";

  const delta =
    job.result && job.source.sizeBytes > 0
      ? formatSizeDelta(job.source.sizeBytes, job.result.sizeBytes)
      : null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated">
            <KindIcon kind={job.source.kind} />
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-foreground">
                {job.source.sanitizedName}
              </p>
              <Badge variant={statusMeta.variant}>
                <StatusIcon
                  className={`h-3 w-3 ${isActive ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>{statusMeta.label}</span>
              </Badge>
            </div>
            <MediaMetadataPill file={job.source} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {job.status === "completed" && job.result && onDownload ? (
            <Button size="sm" onClick={() => onDownload(job)}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download
            </Button>
          ) : null}

          {isActive && onCancel ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onCancel(job.id)}
              aria-label={`Cancel ${job.source.sanitizedName}`}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </Button>
          ) : null}

          {(job.status === "failed" || job.status === "cancelled") && onRetry ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRetry(job.id)}
              aria-label={`Retry ${job.source.sanitizedName}`}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          ) : null}

          {!isActive && onRemove ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onRemove(job.id)}
              aria-label={`Remove ${job.source.sanitizedName}`}
            >
              <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>

      {isActive ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{job.statusMessage ?? statusMeta.label}</span>
            <span className="font-mono tabular-nums">{job.progress}%</span>
          </div>
          <Progress value={job.progress} label={`Progress for ${job.source.sanitizedName}`} />
        </div>
      ) : null}

      {job.status === "completed" && job.result ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-elevated px-3 py-2 text-xs">
          <span className="text-muted-foreground">Output:</span>
          <span className="font-medium text-foreground">{job.result.outputName}</span>
          <span className="text-muted-foreground">· File size:</span>
          <span className="font-mono font-medium tabular-nums text-foreground">
            {formatFileSizeKbMb(job.result.sizeBytes)}
          </span>
          {delta ? (
            <Badge variant={delta.percentChange <= 0 ? "success" : "neutral"}>
              <span className="font-mono tabular-nums">{delta.label}</span>
            </Badge>
          ) : null}
        </div>
      ) : null}

      {job.status === "failed" && job.error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs">
          <p className="font-medium text-destructive">{job.error.message}</p>
          {job.error.suggestion ? (
            <p className="mt-0.5 text-muted-foreground">{job.error.suggestion}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
