"use client";

import { Archive, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatFileSizeKbMb } from "@/lib/utilities/format";
import type { MediaJob } from "@/types/media";

export interface BatchSummaryBarProps {
  jobs: MediaJob[];
  isExportingZip?: boolean;
  onCancelAll?: () => void;
  onClearAll?: () => void;
  onDownloadZip?: () => void;
}

export function BatchSummaryBar({
  jobs,
  isExportingZip = false,
  onCancelAll,
  onClearAll,
  onDownloadZip,
}: BatchSummaryBarProps) {
  if (jobs.length === 0) return null;

  const activeCount = jobs.filter(
    (j) =>
      j.status === "validating" ||
      j.status === "loading-engine" ||
      j.status === "processing" ||
      j.status === "queued"
  ).length;
  const completedJobs = jobs.filter((j) => j.status === "completed");
  const completedCount = completedJobs.length;
  const totalOutputBytes = completedJobs.reduce(
    (sum, j) => sum + (j.result?.sizeBytes ?? 0),
    0
  );
  const failedCount = jobs.filter((j) => j.status === "failed").length;

  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface-elevated p-3.5 sm:flex-row sm:items-center sm:justify-between"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground font-mono tabular-nums">
          {jobs.length} {jobs.length === 1 ? "file" : "files"}
        </span>
        <span className="font-mono tabular-nums">{completedCount} completed</span>
        {activeCount > 0 ? (
          <span className="font-mono tabular-nums text-primary">{activeCount} pending/active</span>
        ) : null}
        {failedCount > 0 ? (
          <span className="font-mono tabular-nums text-destructive">{failedCount} failed</span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {activeCount > 0 && onCancelAll ? (
          <Button variant="outline" size="sm" onClick={onCancelAll}>
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel All
          </Button>
        ) : null}

        {completedCount > 0 && onDownloadZip ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              Total ZIP size:{" "}
              <strong className="text-foreground">{formatFileSizeKbMb(totalOutputBytes)}</strong>
            </span>
            <Button size="sm" disabled={isExportingZip} onClick={onDownloadZip}>
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              {isExportingZip ? "Packaging ZIP..." : `Download ZIP (${completedCount})`}
            </Button>
          </div>
        ) : null}

        {onClearAll ? (
          <Button variant="ghost" size="sm" onClick={onClearAll}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}
