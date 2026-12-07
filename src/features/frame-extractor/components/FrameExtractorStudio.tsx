"use client";

import { CheckCircle2 } from "lucide-react";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { Alert } from "@/components/ui/alert";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { useFrameExtractor } from "../hooks/useFrameExtractor";
import { ExtractedFramesGallery } from "./ExtractedFramesGallery";
import { FrameSettingsPanel } from "./FrameSettingsPanel";
import { FrameViewportPreview } from "./FrameViewportPreview";

export function FrameExtractorStudio() {
  const {
    options,
    updateOptions,
    updateTransform,
    videoMeta,
    frames,
    status,
    progress,
    statusMessage,
    errorMessage,
    rejections,
    dismissRejection,
    dismissAllRejections,
    isExportingZip,
    estimatedFrameCount,
    targetGeometry,
    loadVideoFile,
    runExtraction,
    cancelExtraction,
    removeFrame,
    clearFrames,
    resetWorkspace,
    downloadSingleFrame,
    downloadAllZip,
  } = useFrameExtractor();

  const isBusy = status === "probing" || status === "extracting";

  return (
    <ToolErrorBoundary toolName="Video Frame Extractor">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Video Frame Extractor
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Cut frames from videos at any FPS, reframe or crop aspect ratios (1:1, 16:9,
              9:16, banners, custom), and export lossless or compressed images locally.
            </p>
          </div>
          <CapabilityNotice />
        </div>

        <ValidationErrorBanner
          rejections={rejections}
          onDismiss={dismissRejection}
          onDismissAll={dismissAllRejections}
        />

        {errorMessage ? (
          <Alert variant="destructive" title="Extraction failed">
            {errorMessage}
          </Alert>
        ) : null}

        {status === "completed" && statusMessage ? (
          <Alert variant="success" title="Extraction complete">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {statusMessage}
            </span>
          </Alert>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-5">
            <MediaDropzone
              acceptedFormatsLabel="MP4, WebM, MKV, MOV (100% local video frame extraction)"
              acceptAttribute="video/mp4,video/webm,video/x-matroska,video/quicktime"
              multiple={false}
              compact={Boolean(videoMeta)}
              disabled={isBusy}
              onFilesSelected={loadVideoFile}
            />

            {videoMeta ? (
              <FrameViewportPreview
                videoMeta={videoMeta}
                transform={options.transform}
                targetGeometry={targetGeometry}
                currentTimestampSec={options.currentTimestampSec}
                disabled={isBusy}
                onSeekTimestamp={(sec) => updateOptions({ currentTimestampSec: sec })}
                onUpdateTransform={updateTransform}
                onGrabCurrentFrame={() => {
                  void runExtraction("single-frame");
                }}
                onResetWorkspace={resetWorkspace}
              />
            ) : null}

            <ExtractedFramesGallery
              frames={frames}
              isExportingZip={isExportingZip}
              onDownloadFrame={downloadSingleFrame}
              onRemoveFrame={removeFrame}
              onClearFrames={clearFrames}
              onDownloadAllZip={() => {
                void downloadAllZip();
              }}
            />
          </div>

          <FrameSettingsPanel
            options={options}
            videoMeta={videoMeta}
            targetGeometry={targetGeometry}
            estimatedFrameCount={estimatedFrameCount}
            status={status}
            progress={progress}
            statusMessage={statusMessage}
            onUpdateOptions={updateOptions}
            onUpdateTransform={updateTransform}
            onExtract={() => {
              void runExtraction();
            }}
            onCancel={cancelExtraction}
          />
        </div>
      </div>
    </ToolErrorBoundary>
  );
}
