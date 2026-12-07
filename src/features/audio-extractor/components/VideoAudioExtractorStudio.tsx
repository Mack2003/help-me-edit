"use client";

import { AudioPreviewPlayer } from "@/components/media/AudioPreviewPlayer";
import { BatchSummaryBar } from "@/components/processing/BatchSummaryBar";
import { QueueList } from "@/components/processing/QueueList";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { Badge } from "@/components/ui/badge";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { useAudioExtractor } from "../hooks/useAudioExtractor";
import { VideoAudioSettingsPanel } from "./VideoAudioSettingsPanel";

export function VideoAudioExtractorStudio() {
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
    isProbing,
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
  } = useAudioExtractor();

  const hasActiveJobs = jobs.some(
    (j) => j.status === "loading-engine" || j.status === "processing"
  );

  const selectedJob =
    jobs.find((j) => j.id === selectedJobId) ??
    jobs.find((j) => j.status === "completed") ??
    jobs[0] ??
    null;

  const selectedTrack =
    selectedJob?.probe?.tracks[
      Math.max(
        0,
        Math.min((selectedJob?.probe?.tracks.length ?? 1) - 1, options.selectedTrackIndex)
      )
    ];

  return (
    <ToolErrorBoundary toolName="Video Audio Extractor">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Video Audio Extractor
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Pull lossless audio streams or apply trim, loudness normalization, noise cleanup,
              EQ, and speed edits when extracting from MP4, WebM, MKV &amp; MOV locally.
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
              acceptedFormatsLabel="MP4, WebM, MKV, MOV (100% on-device audio demux & edit)"
              acceptAttribute="video/mp4,video/webm,video/x-matroska,video/quicktime"
              compact={jobs.length > 0}
              disabled={isProbing}
              onFilesSelected={addFiles}
            />

            {selectedJob ? (
              <div className="space-y-3">
                {selectedJob.probe ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs">
                    <span className="font-medium text-foreground">
                      Detected Video Audio:
                    </span>
                    <Badge variant={selectedJob.probe.hasAudio ? "success" : "warning"}>
                      {selectedJob.probe.hasAudio
                        ? `${selectedJob.probe.tracks.length} Track${selectedJob.probe.tracks.length === 1 ? "" : "s"}`
                        : "Silent / No Audio"}
                    </Badge>
                    {selectedTrack?.codec ? (
                      <Badge variant="neutral" className="font-mono uppercase">
                        {selectedTrack.codec}
                      </Badge>
                    ) : null}
                    {selectedTrack?.sampleRate ? (
                      <Badge variant="neutral" className="font-mono">
                        {(selectedTrack.sampleRate / 1000).toFixed(1)} kHz
                      </Badge>
                    ) : null}
                    {selectedTrack?.numberOfChannels ? (
                      <Badge variant="neutral" className="font-mono">
                        {selectedTrack.numberOfChannels}ch
                      </Badge>
                    ) : null}
                  </div>
                ) : null}

                <AudioPreviewPlayer
                  title={selectedJob.source.sanitizedName}
                  peaks={selectedJob.waveformPeaks}
                  durationSec={selectedJob.source.durationSec}
                  sampleRate={selectedTrack?.sampleRate ?? undefined}
                  channels={selectedTrack?.numberOfChannels ?? undefined}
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
              </div>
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
            <VideoAudioSettingsPanel
              options={options}
              selectedProbe={selectedJob?.probe}
              selectedDurationSec={selectedJob?.source.durationSec}
              fileCount={jobs.length}
              hasActiveJobs={hasActiveJobs}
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
