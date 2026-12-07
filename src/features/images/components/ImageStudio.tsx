"use client";

import * as React from "react";
import Image from "next/image";
import { SlidersHorizontal } from "lucide-react";
import { ImageComparisonSlider } from "@/components/media/ImageComparisonSlider";
import { BatchSummaryBar } from "@/components/processing/BatchSummaryBar";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { MaskEditor } from "@/features/images/background-removal/components/mask-editor";
import { ImageProcessingGallery } from "@/features/images/components/ImageProcessingGallery";
import { ImageSettingsPanel } from "@/features/images/components/ImageSettingsPanel";
import { useImageStudio } from "@/features/images/hooks/useImageStudio";
import { formatBytes, formatSizeDelta } from "@/lib/utilities/format";

export function ImageStudio() {
  const {
    options,
    updateOptions,
    applyPreset,
    jobs,
    selectedJobId,
    setSelectedJobId,
    rejections,
    dismissRejection,
    dismissAllRejections,
    isExportingZip,
    addFiles,
    loadSample,
    processAllPending,
    retryJob,
    cancelJob,
    cancelAll,
    removeJob,
    clearAll,
    getMaskForJob,
    applyManualMask,
    downloadSingle,
    downloadZip,
  } = useImageStudio();

  const [editingJobId, setEditingJobId] = React.useState<string | null>(null);

  // Clipboard paste support (Ctrl/Cmd+V) for quick screenshot/image workflows
  React.useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.files;
      if (items && items.length > 0) {
        addFiles(Array.from(items));
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [addFiles]);

  const hasActiveJobs = jobs.some(
    (j) => j.status === "loading-engine" || j.status === "processing"
  );

  const selectedJob =
    jobs.find((j) => j.id === selectedJobId) ??
    jobs.find((j) => j.status === "completed") ??
    jobs[0] ??
    null;

  const selectedMask =
    selectedJob && selectedJob.options.mode === "remove-bg"
      ? getMaskForJob(selectedJob.id)
      : null;

  const isEditingMask = Boolean(selectedJob && editingJobId === selectedJob.id);

  return (
    <ToolErrorBoundary toolName="Image Tools">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Image Studio
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Convert PNG, JPEG, WebP &amp; AVIF, resize, compress, and remove backgrounds locally.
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
              acceptedFormatsLabel="PNG, JPG, JPEG, WebP, AVIF, GIF (or paste with Ctrl+V)"
              acceptAttribute="image/png,image/jpeg,image/webp,image/avif,image/gif"
              compact={jobs.length > 0}
              onFilesSelected={addFiles}
            />

            {/* Try-a-Sample Bar with Context-Matched Geometric Shapes */}
            {jobs.length === 0 ? (
              <div className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      No file handy? Try a local sample
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Test WebP/AVIF compression or AI background removal instantly on-device
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => loadSample("/images/sample-camera.webp", "sample-camera.webp")}
                      className="group flex items-center gap-2.5 rounded-xl border border-border bg-surface-elevated p-1.5 pr-3 text-left transition-colors hover:border-primary/60 cursor-pointer"
                    >
                      <div className="relative h-10 w-13 overflow-hidden rounded-lg border border-border/60 shrink-0">
                        <Image
                          src="/images/sample-camera.webp"
                          alt="Sample mirrorless camera"
                          fill
                          sizes="52px"
                          className="object-cover"
                        />
                      </div>
                      <span className="text-xs font-medium text-foreground group-hover:text-primary">
                        Camera Product
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        loadSample("/images/sample-portrait.webp", "sample-portrait.webp")
                      }
                      className="group flex items-center gap-2.5 rounded-full border border-border bg-surface-elevated p-1.5 pr-3.5 text-left transition-colors hover:border-primary/60 cursor-pointer"
                    >
                      <div className="relative h-10 w-10 overflow-hidden rounded-full border border-border/60 shrink-0">
                        <Image
                          src="/images/sample-portrait.webp"
                          alt="Sample studio portrait"
                          fill
                          sizes="40px"
                          className="object-cover"
                        />
                      </div>
                      <span className="text-xs font-medium text-foreground group-hover:text-primary">
                        Studio Portrait
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Rich Before/After Comparison Preview for Completed Selection */}
            {selectedJob && selectedJob.previewUrl && selectedJob.outputUrl && selectedJob.result ? (
              <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {selectedJob.result.outputName}
                    </span>
                    <Badge variant="success">
                      <span className="font-mono tabular-nums">
                        {formatBytes(selectedJob.source.sizeBytes)} →{" "}
                        {formatBytes(selectedJob.result.sizeBytes)} (
                        {
                          formatSizeDelta(
                            selectedJob.source.sizeBytes,
                            selectedJob.result.sizeBytes
                          ).label
                        }
                        )
                      </span>
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    {selectedMask ? (
                      <Button
                        size="sm"
                        variant={isEditingMask ? "default" : "outline"}
                        onClick={() =>
                          setEditingJobId((cur) =>
                            cur === selectedJob.id ? null : selectedJob.id
                          )
                        }
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                        {isEditingMask ? "Close Edge Editor" : "Refine Edges"}
                      </Button>
                    ) : null}
                    {selectedJob.result.width && selectedJob.result.height ? (
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {selectedJob.result.width}×{selectedJob.result.height} px
                      </span>
                    ) : null}
                  </div>
                </div>

                {isEditingMask && selectedMask && selectedJob.previewUrl ? (
                  <MaskEditor
                    imageUrl={selectedJob.previewUrl}
                    initialMask={selectedMask.mask}
                    maskWidth={selectedMask.width}
                    maskHeight={selectedMask.height}
                    onApply={async (edited) => {
                      await applyManualMask(selectedJob.id, edited);
                      setEditingJobId(null);
                    }}
                    onClose={() => setEditingJobId(null)}
                  />
                ) : (
                  <ImageComparisonSlider
                    beforeUrl={selectedJob.previewUrl}
                    afterUrl={selectedJob.outputUrl}
                    beforeLabel={selectedJob.source.detectedFormat.toUpperCase()}
                    afterLabel={selectedJob.result.outputFormat.toUpperCase()}
                    alt={selectedJob.source.sanitizedName}
                  />
                )}
              </div>
            ) : null}

            <BatchSummaryBar
              jobs={jobs}
              isExportingZip={isExportingZip}
              onCancelAll={cancelAll}
              onClearAll={clearAll}
              onDownloadZip={downloadZip}
            />

            <ImageProcessingGallery
              jobs={jobs}
              selectedJobId={selectedJob?.id ?? null}
              onSelectJob={setSelectedJobId}
              onCancel={cancelJob}
              onRetry={retryJob}
              onRemove={removeJob}
              onDownload={downloadSingle}
            />
          </div>

          <aside>
            <ImageSettingsPanel
              options={options}
              fileCount={jobs.length}
              hasActiveJobs={hasActiveJobs}
              onUpdate={updateOptions}
              onApplyPreset={applyPreset}
              onProcess={processAllPending}
            />
          </aside>
        </div>
      </div>
    </ToolErrorBoundary>
  );
}
