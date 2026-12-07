"use client";

import { BatchSummaryBar } from "@/components/processing/BatchSummaryBar";
import { QueueList } from "@/components/processing/QueueList";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { BatchSettingsPanel } from "@/features/batch-processing/components/BatchSettingsPanel";
import { useBatchStudio } from "@/features/batch-processing/hooks/useBatchStudio";
import type { MediaKind } from "@/types/media";

export function UnifiedBatchStudio() {
  const {
    profile,
    updateImageProfile,
    updateAudioProfile,
    updateVideoProfile,
    jobs,
    visibleJobs,
    filterKind,
    setFilterKind,
    rejections,
    dismissRejection,
    dismissAllRejections,
    isExportingZip,
    addFiles,
    processAllPending,
    retryJob,
    cancelJob,
    cancelAll,
    removeJob,
    clearAll,
    downloadSingle,
    downloadZip,
  } = useBatchStudio();

  const counts = {
    image: jobs.filter((j) => j.source.kind === "image").length,
    audio: jobs.filter((j) => j.source.kind === "audio").length,
    video: jobs.filter((j) => j.source.kind === "video").length,
    total: jobs.length,
  };

  const hasActiveJobs = jobs.some(
    (j) => j.status === "loading-engine" || j.status === "processing"
  );

  return (
    <ToolErrorBoundary toolName="Batch Converter">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Batch Converter
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Queue images, audio, and video together with bounded concurrency, per-item controls,
              and streaming ZIP export.
            </p>
          </div>
          <CapabilityNotice />
        </div>

        <ValidationErrorBanner
          rejections={rejections}
          onDismiss={dismissRejection}
          onDismissAll={dismissAllRejections}
        />

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            <MediaDropzone
              acceptedFormatsLabel="PNG, JPG, WebP, AVIF, MP3, Opus, WAV, FLAC, AAC, MP4, WebM, MKV, MOV"
              acceptAttribute="image/*,audio/*,video/*"
              compact={jobs.length > 0}
              onFilesSelected={addFiles}
            />

            <BatchSummaryBar
              jobs={jobs}
              isExportingZip={isExportingZip}
              onCancelAll={cancelAll}
              onClearAll={clearAll}
              onDownloadZip={downloadZip}
            />

            {jobs.length > 0 ? (
              <div
                role="tablist"
                aria-label="Filter queued files by media kind"
                className="flex flex-wrap items-center gap-1.5"
              >
                {(
                  [
                    { id: "all", label: `All (${counts.total})` },
                    { id: "image", label: `Images (${counts.image})` },
                    { id: "audio", label: `Audio (${counts.audio})` },
                    { id: "video", label: `Video (${counts.video})` },
                  ] as Array<{ id: MediaKind | "all"; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filterKind === tab.id}
                    onClick={() => setFilterKind(tab.id)}
                    className={`rounded-lg border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      filterKind === tab.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-surface text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : null}

            <QueueList
              jobs={visibleJobs}
              onCancel={cancelJob}
              onRetry={retryJob}
              onRemove={removeJob}
              onDownload={downloadSingle}
            />
          </div>

          <aside>
            <BatchSettingsPanel
              profile={profile}
              counts={counts}
              hasActiveJobs={hasActiveJobs}
              onUpdateImage={updateImageProfile}
              onUpdateAudio={updateAudioProfile}
              onUpdateVideo={updateVideoProfile}
              onProcess={processAllPending}
            />
          </aside>
        </div>
      </div>
    </ToolErrorBoundary>
  );
}
