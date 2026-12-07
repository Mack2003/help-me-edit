"use client";

import { AudioPreviewPlayer } from "@/components/media/AudioPreviewPlayer";
import { BatchSummaryBar } from "@/components/processing/BatchSummaryBar";
import { QueueList } from "@/components/processing/QueueList";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { AudioSettingsPanel } from "@/features/audio/components/AudioSettingsPanel";
import { useAudioStudio } from "@/features/audio/hooks/useAudioStudio";

export function AudioStudio() {
  const {
    options,
    updateOptions,
    applyPreset,
    applyFxPreset,
    updateEdit,
    resetEdits,
    jobs,
    selectedJobId,
    setSelectedJobId,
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
  } = useAudioStudio();

  const hasActiveJobs = jobs.some(
    (j) => j.status === "loading-engine" || j.status === "processing"
  );

  const selectedJob =
    jobs.find((j) => j.id === selectedJobId) ??
    jobs.find((j) => j.status === "completed") ??
    jobs[0] ??
    null;

  return (
    <ToolErrorBoundary toolName="Audio Tools">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Audio Studio
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Convert MP3, Opus, WAV, FLAC, AAC &amp; OGG, configure bitrates/sample rates, and trim
              tracks locally.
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
              acceptedFormatsLabel="MP3, Opus, WAV, FLAC, AAC (.m4a/.aac), OGG"
              acceptAttribute="audio/mpeg,audio/opus,audio/ogg,audio/wav,audio/flac,audio/aac,audio/mp4"
              compact={jobs.length > 0}
              onFilesSelected={addFiles}
            />

            {selectedJob ? (
              <AudioPreviewPlayer
                title={selectedJob.source.sanitizedName}
                peaks={selectedJob.meta?.peaks ?? []}
                durationSec={selectedJob.source.durationSec}
                sampleRate={selectedJob.meta?.sampleRate}
                channels={selectedJob.meta?.channels}
                sourceUrl={selectedJob.previewUrl}
                outputUrl={selectedJob.outputUrl}
                outputName={selectedJob.result?.outputName}
                sourceBytes={selectedJob.source.sizeBytes}
                outputBytes={selectedJob.result?.sizeBytes}
                trimEnabled={options.trimEnabled}
                trimStartSec={options.trimStartSec}
                trimEndSec={options.trimEndSec}
                liveEditConfig={options.edit}
              />
            ) : null}

            <BatchSummaryBar
              jobs={jobs}
              isExportingZip={isExportingZip}
              onCancelAll={cancelAll}
              onClearAll={clearAll}
              onDownloadZip={downloadZip}
            />

            {jobs.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>Inspect track:</span>
                {jobs.map((job) => (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => setSelectedJobId(job.id)}
                    className={`rounded-md border px-2 py-1 text-xs transition-colors cursor-pointer ${
                      selectedJob?.id === job.id
                        ? "border-primary bg-primary/10 font-medium text-primary"
                        : "border-border bg-surface hover:bg-surface-elevated"
                    }`}
                  >
                    {job.source.sanitizedName}
                  </button>
                ))}
              </div>
            ) : null}

            <QueueList
              jobs={jobs}
              onCancel={cancelJob}
              onRetry={retryJob}
              onRemove={removeJob}
              onDownload={downloadSingle}
            />
          </div>

          <aside>
            <AudioSettingsPanel
              options={options}
              fileCount={jobs.length}
              hasActiveJobs={hasActiveJobs}
              selectedDurationSec={selectedJob?.source.durationSec}
              onUpdate={updateOptions}
              onApplyPreset={applyPreset}
              onApplyFxPreset={applyFxPreset}
              onUpdateEdit={updateEdit}
              onResetEdits={resetEdits}
              onProcess={processAllPending}
            />
          </aside>
        </div>
      </div>
    </ToolErrorBoundary>
  );
}
