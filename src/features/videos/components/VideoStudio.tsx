"use client";

import { VideoPreviewPlayer } from "@/components/media/VideoPreviewPlayer";
import { BatchSummaryBar } from "@/components/processing/BatchSummaryBar";
import { QueueList } from "@/components/processing/QueueList";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { VideoBgMaskStudio } from "@/features/videos/background-removal/components/VideoBgMaskStudio";
import { VideoEligibilityCard } from "@/features/videos/components/VideoEligibilityCard";
import { VideoSettingsPanel } from "@/features/videos/components/VideoSettingsPanel";
import { useVideoStudio } from "@/features/videos/hooks/useVideoStudio";

export function VideoStudio() {
  const {
    options,
    updateOptions,
    updateBgControls,
    preferWebGpu,
    jobs,
    selectedJobId,
    setSelectedJobId,
    rejections,
    dismissRejection,
    dismissAllRejections,
    isAnalyzing,
    isSceneAnalyzing,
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
  } = useVideoStudio();

  const hasActiveJobs = jobs.some(
    (j) => j.status === "loading-engine" || j.status === "processing"
  );

  const selectedJob =
    jobs.find((j) => j.id === selectedJobId) ??
    jobs.find((j) => j.status === "completed") ??
    jobs[0] ??
    null;

  return (
    <ToolErrorBoundary toolName="Video Tools">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Video Studio
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Convert MP4, WebM, MKV &amp; MOV, resize resolution, adjust FPS, preserve audio, and
              remove backgrounds locally.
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
              acceptedFormatsLabel="MP4, WebM, MKV, MOV (analyzed locally before processing)"
              acceptAttribute="video/mp4,video/webm,video/x-matroska,video/quicktime"
              compact={jobs.length > 0}
              disabled={isAnalyzing}
              onFilesSelected={addFiles}
            />

            {selectedJob?.eligibility ? (
              <VideoEligibilityCard
                report={selectedJob.eligibility}
                onApply720p={() => updateOptions({ resolutionPreset: "720p" })}
              />
            ) : null}

            {options.mode === "remove-bg" && selectedJob ? (
              <VideoBgMaskStudio
                analysis={selectedJob.sceneAnalysis ?? null}
                isAnalyzing={isSceneAnalyzing}
                controls={options.bgControls}
                bgStyle={options.bgStyle}
                bgColor={options.bgColor}
                preferWebGpu={preferWebGpu}
                onUpdateControls={updateBgControls}
              />
            ) : null}

            {selectedJob ? (
              <VideoPreviewPlayer
                title={selectedJob.source.sanitizedName}
                sourceUrl={selectedJob.previewUrl}
                outputUrl={selectedJob.outputUrl}
                outputName={selectedJob.result?.outputName}
                sourceBytes={selectedJob.source.sizeBytes}
                outputBytes={selectedJob.result?.sizeBytes}
                width={selectedJob.result?.width ?? selectedJob.source.width}
                height={selectedJob.result?.height ?? selectedJob.source.height}
                durationSec={selectedJob.result?.durationSec ?? selectedJob.source.durationSec}
                engineLabel={selectedJob.usedFallbackEngine}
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
                <span>Inspect video:</span>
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
            <VideoSettingsPanel
              options={options}
              fileCount={jobs.length}
              hasActiveJobs={hasActiveJobs}
              isAnalyzing={isAnalyzing}
              onUpdate={updateOptions}
              onUpdateBgControls={updateBgControls}
              onProcess={processAllPending}
            />
          </aside>
        </div>
      </div>
    </ToolErrorBoundary>
  );
}
