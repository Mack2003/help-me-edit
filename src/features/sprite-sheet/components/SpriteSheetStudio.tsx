"use client";

import * as React from "react";
import { CheckCircle2, Film, Grid } from "lucide-react";
import { VideoCropPreview } from "@/components/media/VideoCropPreview";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { Alert } from "@/components/ui/alert";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { useAutoSpriteSheet } from "../hooks/useAutoSpriteSheet";
import { useSpriteSheet } from "../hooks/useSpriteSheet";
import { AutoSpriteLiveProgress } from "./AutoSpriteLiveProgress";
import { AutoSpritePipelinePanel } from "./AutoSpritePipelinePanel";
import { SpriteFrameTray } from "./SpriteFrameTray";
import { SpriteSettingsPanel } from "./SpriteSettingsPanel";
import { SpriteSheetCanvasStage } from "./SpriteSheetCanvasStage";

type SpriteStudioMode = "manual" | "auto-video";

export function SpriteSheetStudio() {
  const [mode, setMode] = React.useState<SpriteStudioMode>("manual");

  const {
    config,
    updateConfig,
    frames,
    layout,
    sheetName,
    setSheetName,
    selectedFrameId,
    setSelectedFrameId,
    swapSourceIndex,
    handleTileSwapAction,
    swapFrames,
    moveFrame,
    duplicateFrame,
    removeFrame,
    reverseFrames,
    shiftFrames,
    bounceFrames,
    sortFramesBySerial,
    serialSortNotice,
    clearFrames,
    addImageFiles,
    importBlobs,
    upsertFrameBlob,
    markAutoSerialSorted,
    rejections,
    dismissRejection,
    dismissAllRejections,
    isExporting,
    downloadSheetImage,
    downloadAtlasJson,
    downloadCssMap,
    downloadBundleZip,
  } = useSpriteSheet();

  const handleAutoFramesReady = React.useCallback(
    async (generatedFrames: ReadonlyArray<{ name: string; blob: Blob }>) => {
      await importBlobs(generatedFrames, true);
    },
    [importBlobs]
  );

  const auto = useAutoSpriteSheet({
    onClearSheet: clearFrames,
    onSyncFrame: upsertFrameBlob,
    onFinalizeSerial: markAutoSerialSorted,
    onFramesGenerated: handleAutoFramesReady,
  });

  const combinedRejections =
    mode === "auto-video" ? [...auto.rejections, ...rejections] : rejections;

  return (
    <ToolErrorBoundary toolName="Sprite Sheet Studio">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Sprite Sheet Generator
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Combine individual images manually or use the Auto Sprite Sheet Generator to crop a
              video, extract frames, remove backgrounds, and build a serial sprite atlas locally.
            </p>
          </div>
          <CapabilityNotice />
        </div>

        {/* Mode Tabs: Manual Images vs Auto Video-to-Sprite Sheet Generator */}
        <div
          role="tablist"
          aria-label="Sprite sheet workflow mode"
          className="inline-flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface-elevated p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "manual"}
            onClick={() => setMode("manual")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === "manual"
                ? "border border-border bg-surface text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Grid className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Manual Images → Sprite Sheet</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === "auto-video"}
            onClick={() => setMode("auto-video")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              mode === "auto-video"
                ? "border border-border bg-surface text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Film className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Auto Sprite Sheet Generator (Video → BG Remove → Sheet)</span>
          </button>
        </div>

        <ValidationErrorBanner
          rejections={combinedRejections}
          onDismiss={(id) => {
            dismissRejection(id);
            auto.dismissRejection(id);
          }}
          onDismissAll={() => {
            dismissAllRejections();
            auto.dismissAllRejections();
          }}
        />

        {mode === "auto-video" && auto.errorMessage ? (
          <Alert variant="destructive" title="Auto Sprite Sheet failed">
            {auto.errorMessage}
          </Alert>
        ) : null}

        {mode === "auto-video" && auto.progressState.stage === "completed" ? (
          <Alert variant="success" title="Auto Sprite Sheet ready">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {auto.progressState.message} You can tweak columns, spacing, swap tiles, or download below.
            </span>
          </Alert>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-5">
            {mode === "auto-video" ? (
              <>
                <MediaDropzone
                  acceptedFormatsLabel="MP4, WebM, MKV, MOV (Video cropped, frames extracted & cutout locally)"
                  acceptAttribute="video/mp4,video/webm,video/x-matroska,video/quicktime"
                  multiple={false}
                  compact={Boolean(auto.videoMeta)}
                  disabled={auto.isRunning || auto.isProbing}
                  onFilesSelected={auto.loadVideoFile}
                />

                {auto.videoMeta ? (
                  <VideoCropPreview
                    videoMeta={auto.videoMeta}
                    transform={auto.config.transform}
                    targetGeometry={auto.targetGeometry}
                    currentTimestampSec={auto.currentTimestampSec}
                    disabled={auto.isRunning}
                    onSeekTimestamp={auto.setCurrentTimestampSec}
                    onUpdateTransform={auto.updateTransform}
                    onResetWorkspace={auto.resetVideo}
                  />
                ) : null}

                <AutoSpriteLiveProgress
                  progressState={auto.progressState}
                  liveFrames={auto.liveFrames}
                  estimatedFrameCount={auto.estimatedFrameCount}
                  removeBackground={auto.config.removeBackground}
                  sheetFrameCount={frames.length}
                  isRunning={auto.isRunning}
                  onCancel={auto.cancelPipeline}
                />
              </>
            ) : (
              <MediaDropzone
                acceptedFormatsLabel="PNG, WebP, JPEG, AVIF, GIF (Serial filenames auto-arranged)"
                acceptAttribute="image/png,image/webp,image/jpeg,image/avif,image/gif"
                multiple
                compact={frames.length > 0}
                onFilesSelected={addImageFiles}
              />
            )}

            <SpriteFrameTray
              frames={frames}
              selectedFrameId={selectedFrameId}
              swapSourceIndex={swapSourceIndex}
              serialSortNotice={serialSortNotice}
              onSelectFrame={setSelectedFrameId}
              onTileSwapAction={handleTileSwapAction}
              onSwapFrames={swapFrames}
              onMoveFrame={moveFrame}
              onDuplicateFrame={duplicateFrame}
              onRemoveFrame={removeFrame}
              onReverseFrames={reverseFrames}
              onShiftFrames={shiftFrames}
              onBounceFrames={bounceFrames}
              onSortBySerial={sortFramesBySerial}
              onClearFrames={clearFrames}
            />

            <SpriteSheetCanvasStage
              frames={frames}
              layout={layout}
              config={config}
              selectedFrameId={selectedFrameId}
              swapSourceIndex={swapSourceIndex}
              onTileSwapAction={handleTileSwapAction}
              onSelectFrame={setSelectedFrameId}
            />
          </div>

          <aside className="space-y-5">
            {mode === "auto-video" ? (
              <AutoSpritePipelinePanel
                config={auto.config}
                videoMeta={auto.videoMeta}
                targetGeometry={auto.targetGeometry}
                estimatedFrameCount={auto.estimatedFrameCount}
                progressState={auto.progressState}
                isProbing={auto.isProbing}
                isRunning={auto.isRunning}
                onUpdateConfig={auto.updateConfig}
                onUpdateTransform={auto.updateTransform}
                onRunPipeline={() => {
                  void auto.runPipeline();
                }}
                onCancelPipeline={auto.cancelPipeline}
              />
            ) : null}

            <SpriteSettingsPanel
              config={config}
              layout={layout}
              frameCount={frames.length}
              sheetName={sheetName}
              isExporting={isExporting}
              sticky={mode === "manual"}
              onUpdateConfig={updateConfig}
              onChangeSheetName={setSheetName}
              onDownloadSheet={() => {
                void downloadSheetImage();
              }}
              onDownloadAtlas={downloadAtlasJson}
              onDownloadCss={downloadCssMap}
              onDownloadZip={() => {
                void downloadBundleZip();
              }}
            />
          </aside>
        </div>
      </div>
    </ToolErrorBoundary>
  );
}
