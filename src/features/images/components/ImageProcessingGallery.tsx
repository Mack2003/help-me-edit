"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ImageStudioJob } from "@/features/images/hooks/useImageStudio";
import {
  formatBytes,
  formatFileSizeKbMb,
  formatSizeDelta,
} from "@/lib/utilities/format";
import type { JobStatus, MediaJob } from "@/types/media";

export interface ImageProcessingGalleryProps {
  jobs: ImageStudioJob[];
  selectedJobId: string | null;
  refiningJobId?: string | null;
  onSelectJob: (id: string) => void;
  onRefine?: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
  onDownload: (job: MediaJob<unknown>) => void;
}

const STATUS_BADGE_MAP: Record<
  JobStatus,
  { label: string; badgeClass: string }
> = {
  queued: { label: "Queued", badgeClass: "bg-black/70 text-white border-white/20" },
  validating: { label: "Validating", badgeClass: "bg-black/75 text-sky-200 border-sky-400/40" },
  "loading-engine": {
    label: "Loading AI",
    badgeClass: "bg-black/80 text-teal-200 border-teal-400/40",
  },
  processing: { label: "Processing", badgeClass: "bg-black/80 text-emerald-200 border-emerald-400/50" },
  completed: { label: "Completed", badgeClass: "bg-emerald-950/85 text-emerald-200 border-emerald-400/50" },
  failed: { label: "Failed", badgeClass: "bg-red-950/90 text-red-200 border-red-400/50" },
  cancelled: { label: "Cancelled", badgeClass: "bg-amber-950/85 text-amber-200 border-amber-400/50" },
};

export function ImageProcessingGallery({
  jobs,
  selectedJobId,
  refiningJobId = null,
  onSelectJob,
  onRefine,
  onCancel,
  onRetry,
  onRemove,
  onDownload,
}: ImageProcessingGalleryProps) {
  const [processingOpen, setProcessingOpen] = React.useState(true);
  const [resultsOpen, setResultsOpen] = React.useState(true);
  const [activeOverlayJobId, setActiveOverlayJobId] = React.useState<string | null>(null);

  if (jobs.length === 0) return null;

  const completedJobs = jobs.filter(
    (j) => j.status === "completed" && j.result && j.outputUrl
  );
  const activeCount = jobs.filter(
    (j) =>
      j.status === "validating" ||
      j.status === "loading-engine" ||
      j.status === "processing"
  ).length;
  const failedJobs = jobs.filter((j) => j.status === "failed" && j.error);

  return (
    <div className="space-y-4" aria-label="Processing queue">
      {/* Section 1: Collapsible Uploaded & Processing Grid */}
      <section className="overflow-hidden rounded-2xl border border-border bg-surface">
        <button
          type="button"
          onClick={() => setProcessingOpen((prev) => !prev)}
          aria-expanded={processingOpen}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-elevated cursor-pointer"
        >
          <div className="flex flex-wrap items-center gap-2">
            {processingOpen ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            )}
            <h2 className="text-sm font-semibold text-foreground">
              Upload &amp; Processing Queue
            </h2>
            <Badge variant="neutral">
              <span className="font-mono tabular-nums">{jobs.length}</span>
            </Badge>
            {activeCount > 0 ? (
              <Badge variant="primary">
                <span className="font-mono tabular-nums">{activeCount} active</span>
              </Badge>
            ) : null}
          </div>
          <span className="text-xs text-muted-foreground">
            {processingOpen ? "Collapse" : "Expand"}
          </span>
        </button>

        {processingOpen ? (
          <div className="border-t border-border p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {jobs.map((job) => {
                const isActive =
                  job.status === "validating" ||
                  job.status === "loading-engine" ||
                  job.status === "processing";
                const isSelected = selectedJobId === job.id;
                const statusInfo = STATUS_BADGE_MAP[job.status];
                const pct =
                  job.status === "completed" ? 100 : Math.max(0, Math.min(100, job.progress));

                return (
                  <div
                    key={job.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectJob(job.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectJob(job.id);
                      }
                    }}
                    className={`group relative aspect-square overflow-hidden rounded-xl border bg-surface-elevated transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-primary ${
                      isSelected
                        ? "border-primary ring-2 ring-primary/40"
                        : "border-border hover:border-primary/50"
                    }`}
                  >
                    {job.previewUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={job.previewUrl}
                        alt={job.source.sanitizedName}
                        className="h-full w-full object-cover"
                      />
                    ) : null}

                    {/* Top status pill + contextual action */}
                    <div className="absolute inset-x-2 top-2 flex items-start justify-between gap-1">
                      <span
                        className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-xs ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.label}
                      </span>

                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isActive ? (
                          <button
                            type="button"
                            onClick={() => onCancel(job.id)}
                            aria-label={`Cancel ${job.source.sanitizedName}`}
                            title="Cancel"
                            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/25 bg-black/75 text-white transition-colors hover:bg-red-600 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <>
                            {(job.status === "failed" || job.status === "cancelled") ? (
                              <button
                                type="button"
                                onClick={() => onRetry(job.id)}
                                aria-label={`Retry ${job.source.sanitizedName}`}
                                title="Retry"
                                className="flex h-6 w-6 items-center justify-center rounded-md border border-white/25 bg-black/75 text-white transition-colors hover:bg-primary cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => onRemove(job.id)}
                              aria-label={`Remove ${job.source.sanitizedName}`}
                              title="Remove"
                              className="flex h-6 w-6 items-center justify-center rounded-md border border-white/25 bg-black/75 text-white/90 transition-colors hover:bg-red-600 hover:text-white cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Bottom dark gradient overlay with percentage + progress bar */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2.5 pt-8 pb-2.5 text-white">
                      <p className="truncate text-xs font-medium leading-tight">
                        {job.source.sanitizedName}
                      </p>

                      <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
                        <span className="truncate text-white/80">
                          {isActive
                            ? job.statusMessage ?? statusInfo.label
                            : formatBytes(job.source.sizeBytes)}
                        </span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-white">
                          {pct}%
                        </span>
                      </div>

                      <div
                        role="progressbar"
                        aria-label={`Progress for ${job.source.sanitizedName}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={pct}
                        className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/25"
                      >
                        <div
                          className={`h-full rounded-full transition-[width] duration-200 ${
                            job.status === "failed"
                              ? "bg-red-400"
                              : job.status === "completed"
                                ? "bg-emerald-400"
                                : "bg-teal-400"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {failedJobs.length > 0 ? (
              <div className="mt-3 space-y-1.5">
                {failedJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                    <div className="min-w-0">
                      <p className="font-medium text-destructive">
                        {job.source.sanitizedName}: {job.error?.message}
                      </p>
                      {job.error?.suggestion ? (
                        <p className="text-muted-foreground">{job.error.suggestion}</p>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Section 2: Collapsible Completed Results Preview Grid */}
      {completedJobs.length > 0 ? (
        <section className="overflow-hidden rounded-2xl border border-border bg-surface">
          <button
            type="button"
            onClick={() => setResultsOpen((prev) => !prev)}
            aria-expanded={resultsOpen}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-elevated cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-2">
              {resultsOpen ? (
                <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              )}
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-foreground">
                Processed Results
              </h2>
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                <span className="font-mono tabular-nums">{completedJobs.length} ready</span>
              </Badge>
            </div>
            <span className="text-xs text-muted-foreground">
              {resultsOpen ? "Collapse" : "Expand"}
            </span>
          </button>

          {resultsOpen ? (
            <div className="border-t border-border p-3 sm:p-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {completedJobs.map((job) => {
                  const res = job.result!;
                  const delta =
                    job.source.sizeBytes > 0
                      ? formatSizeDelta(job.source.sizeBytes, res.sizeBytes)
                      : null;
                  const isSelected = selectedJobId === job.id;

                  return (
                    <div
                      key={job.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        onSelectJob(job.id);
                        setActiveOverlayJobId((cur) => (cur === job.id ? null : job.id));
                      }}
                      onMouseLeave={() => {
                        if (activeOverlayJobId === job.id) setActiveOverlayJobId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectJob(job.id);
                          setActiveOverlayJobId((cur) => (cur === job.id ? null : job.id));
                        }
                      }}
                      className={`bg-checkerboard group relative aspect-square overflow-hidden rounded-xl border transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-primary ${
                        isSelected
                          ? "border-primary ring-2 ring-primary/40"
                          : "border-border hover:border-primary/50"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={job.outputUrl!}
                        alt={res.outputName}
                        className="h-full w-full object-contain"
                      />

                      {/* Top format pill + Refined status */}
                      <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex items-start justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <span className="rounded-md border border-white/25 bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-white backdrop-blur-xs">
                            {res.outputFormat}
                          </span>
                          {(job.options.refinePass ?? 0) > 0 ? (
                            <span className="rounded-md border border-teal-400/40 bg-teal-950/85 px-1.5 py-0.5 font-mono text-[9px] font-medium text-teal-200 backdrop-blur-xs">
                              Refined
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Clean centered hover overlay scrim with stacked actions one by one */}
                      <div
                        className={`absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/65 p-3 pb-11 backdrop-blur-[2px] transition-opacity duration-150 ${
                          refiningJobId === job.id || activeOverlayJobId === job.id
                            ? "opacity-100 pointer-events-auto"
                            : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto"
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex w-28 max-w-full flex-col gap-1.5">
                          {onRefine ? (
                            <button
                              type="button"
                              onClick={() => onRefine(job.id)}
                              disabled={refiningJobId === job.id}
                              aria-label={`Refine ${res.outputName}`}
                              title="Open brush refiner on this edited output"
                              className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-teal-400/60 bg-teal-950/90 px-2.5 text-[11px] font-semibold text-teal-100 shadow-sm transition-colors hover:bg-primary hover:text-primary-foreground cursor-pointer disabled:opacity-60"
                            >
                              {refiningJobId === job.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Sparkles className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Refine</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => onRetry(job.id)}
                            disabled={refiningJobId === job.id}
                            aria-label={`Retry ${res.outputName}`}
                            title="Recreate background removal from original image"
                            className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-white/25 bg-black/80 px-2.5 text-[11px] font-semibold text-white shadow-sm transition-colors hover:bg-white/20 cursor-pointer disabled:opacity-60"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            <span>Retry</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDownload(job)}
                            className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 cursor-pointer"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>Download</span>
                          </button>
                        </div>
                      </div>

                      {/* Bottom dark gradient overlay with output metadata */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-2.5 pt-8 pb-2.5 text-white">
                        <p className="truncate text-xs font-medium leading-tight">
                          {res.outputName}
                        </p>
                        <div className="mt-1 flex items-center justify-between gap-1.5 text-[10px] text-white/85">
                          <span className="truncate font-mono tabular-nums">
                            File size: {formatFileSizeKbMb(res.sizeBytes)}
                          </span>
                          {delta ? (
                            <span
                              className={`font-mono tabular-nums font-medium ${
                                delta.percentChange <= 0 ? "text-emerald-300" : "text-white/85"
                              }`}
                            >
                              {delta.label}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
