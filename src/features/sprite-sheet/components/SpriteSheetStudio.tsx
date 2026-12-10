"use client";

import * as React from "react";
import { CheckCircle2, Film, Grid } from "lucide-react";
import { CutoutRefinerModal } from "@/components/media/CutoutRefinerModal";
import { VideoCropPreview } from "@/components/media/VideoCropPreview";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import { ValidationErrorBanner } from "@/components/upload/ValidationErrorBanner";
import { useAutoSpriteSheet } from "../hooks/useAutoSpriteSheet";
import { useSpriteSheet, type SpriteFrameItem } from "../hooks/useSpriteSheet";
import { AutoSpriteLiveProgress } from "./AutoSpriteLiveProgress";
import { AutoSpritePipelinePanel } from "./AutoSpritePipelinePanel";
import { SpriteAnimationRangesPanel } from "./SpriteAnimationRangesPanel";
import { SpriteFrameTray } from "./SpriteFrameTray";
import { SpriteSettingsPanel } from "./SpriteSettingsPanel";
import { SpriteSheetCanvasStage } from "./SpriteSheetCanvasStage";

type SpriteStudioMode = "manual" | "auto-video";

export function SpriteSheetStudio() {
  const [mode, setMode] = React.useState<SpriteStudioMode>("manual");
  const [batchClipName, setBatchClipName] = React.useState("");
  const [appendNextBatch, setAppendNextBatch] = React.useState(true);
  const [activePreviewAnimId, setActivePreviewAnimId] = React.useState<string | null>(null);
  const [refinerTarget, setRefinerTarget] = React.useState<{
    frame: SpriteFrameItem;
    blob: Blob;
  } | null>(null);

  const {
    config,
    updateConfig,
    frames,
    animations,
    addAnimationRange,
    updateAnimationRange,
    removeAnimationRange,
    resetAnimationRangesFromBatches,
    atlasJsonPreview,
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
    snapshotFrameOutput,
    applyRefinedFrameBlob,
    retryFrame,
    refiningFrameId,
    markAutoSerialSorted,
    rejections,
    dismissRejection,
    dismissAllRejections,
    isExporting,
    exportEstimate,
    setSizeCalculationSuspended,
    isSizeCalculationSuspended,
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

  const openFrameRefinerModal = React.useCallback(
    async (frameId: string) => {
      if (auto.isRunning || refiningFrameId) return;
      const snapshot = await snapshotFrameOutput(frameId);
      if (snapshot) {
        setSelectedFrameId(snapshot.frame.id);
        auto.setSelectedLiveFrameName(snapshot.frame.name);
        setRefinerTarget(snapshot);
      }
    },
    [auto, refiningFrameId, setSelectedFrameId, snapshotFrameOutput]
  );

  const handleRetrySpriteFrame = React.useCallback(
    async (frameId: string) => {
      const retried = await retryFrame(frameId);
      if (retried) {
        auto.syncRefinedLiveFrame(retried.name, retried.blob, retried.refinePass);
      }
    },
    [retryFrame, auto]
  );

  const selectedSpriteFrame = React.useMemo(
    () => frames.find((f) => f.id === selectedFrameId) ?? null,
    [frames, selectedFrameId]
  );
  const refiningSpriteFrameName = React.useMemo(
    () => frames.find((f) => f.id === refiningFrameId)?.name ?? null,
    [frames, refiningFrameId]
  );
  const effectiveSelectedLiveName =
    auto.selectedLiveFrameName ?? selectedSpriteFrame?.name ?? null;

  const handleSelectLiveFrame = React.useCallback(
    (frameName: string) => {
      auto.setSelectedLiveFrameName(frameName);
      const match = frames.find((f) => f.name === frameName);
      if (match) setSelectedFrameId(match.id);
    },
    [auto, frames, setSelectedFrameId]
  );

  const handleRefineLiveFrame = React.useCallback(
    (frameName: string) => {
      auto.setSelectedLiveFrameName(frameName);
      const match = frames.find((f) => f.name === frameName);
      if (match) {
        void openFrameRefinerModal(match.id);
      }
    },
    [auto, frames, openFrameRefinerModal]
  );

  const handleRetryLiveFrame = React.useCallback(
    (frameName: string) => {
      auto.setSelectedLiveFrameName(frameName);
      const match = frames.find((f) => f.name === frameName);
      if (match) {
        setSelectedFrameId(match.id);
        void handleRetrySpriteFrame(match.id);
      }
    },
    [auto, frames, setSelectedFrameId, handleRetrySpriteFrame]
  );

  React.useEffect(() => {
    setSizeCalculationSuspended(auto.isRunning);
  }, [auto.isRunning, setSizeCalculationSuspended]);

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
                    trimRange={{
                      startSec: auto.config.startSec,
                      endSec:
                        auto.config.endSec > auto.config.startSec
                          ? auto.config.endSec
                          : auto.videoMeta.durationSec,
                      onChangeRange: auto.setTrimRange,
                    }}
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
                  selectedFrameName={effectiveSelectedLiveName}
                  refiningFrameName={refiningSpriteFrameName}
                  onSelectFrame={handleSelectLiveFrame}
                  onRefineFrame={handleRefineLiveFrame}
                  onRetryFrame={handleRetryLiveFrame}
                  onCancel={auto.cancelPipeline}
                />
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3.5 sm:flex-row sm:items-end sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Label htmlFor="manual-batch-clip-name" className="text-xs">
                      Animation Batch Name (optional)
                    </Label>
                    <Input
                      id="manual-batch-clip-name"
                      value={batchClipName}
                      onChange={(e) => setBatchClipName(e.target.value)}
                      placeholder="Auto-detect from filenames (or type e.g. walk, idle)"
                      className="h-8 font-mono text-xs"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-elevated/50 px-3 py-2">
                    <div>
                      <p className="text-xs font-medium text-foreground">
                        Append Batch to Sheet
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        Keep existing animations &amp; stack next clip
                      </p>
                    </div>
                    <Switch
                      id="manual-append-batch-toggle"
                      checked={appendNextBatch}
                      onCheckedChange={setAppendNextBatch}
                      aria-label="Append uploaded batch after existing animations"
                    />
                  </div>
                </div>

                <MediaDropzone
                  acceptedFormatsLabel="PNG, WebP, JPEG, AVIF, GIF (Batches grouped & serial-ordered automatically)"
                  acceptAttribute="image/png,image/webp,image/jpeg,image/avif,image/gif"
                  multiple
                  compact={frames.length > 0}
                  onFilesSelected={(selected) => {
                    void addImageFiles(selected, {
                      groupName: batchClipName.trim() || undefined,
                      replace: !appendNextBatch,
                    });
                  }}
                />
              </div>
            )}

            <SpriteFrameTray
              frames={frames}
              selectedFrameId={selectedFrameId}
              swapSourceIndex={swapSourceIndex}
              serialSortNotice={serialSortNotice}
              refiningFrameId={refiningFrameId}
              isBusy={auto.isRunning}
              onSelectFrame={(id) => {
                setSelectedFrameId(id);
                const match = frames.find((f) => f.id === id);
                if (match) auto.setSelectedLiveFrameName(match.name);
              }}
              onRefineFrame={(id) => {
                void openFrameRefinerModal(id);
              }}
              onRetryFrame={(id) => {
                void handleRetrySpriteFrame(id);
              }}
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

            <SpriteAnimationRangesPanel
              frameCount={frames.length}
              animations={animations}
              layout={layout}
              atlasJsonPreview={atlasJsonPreview}
              activePreviewAnimId={activePreviewAnimId}
              onSelectPreviewAnimId={setActivePreviewAnimId}
              onAddRange={addAnimationRange}
              onUpdateRange={updateAnimationRange}
              onRemoveRange={removeAnimationRange}
              onResetFromBatches={resetAnimationRangesFromBatches}
            />

            <SpriteSheetCanvasStage
              frames={frames}
              layout={layout}
              config={config}
              selectedFrameId={selectedFrameId}
              swapSourceIndex={swapSourceIndex}
              activeAnimation={
                animations.find((a) => a.id === activePreviewAnimId) ?? null
              }
              refiningFrameId={refiningFrameId}
              isBusy={auto.isRunning}
              onTileSwapAction={handleTileSwapAction}
              onSelectFrame={(id) => {
                setSelectedFrameId(id);
                const match = frames.find((f) => f.id === id);
                if (match) auto.setSelectedLiveFrameName(match.name);
              }}
              onRefineFrame={(id) => {
                void openFrameRefinerModal(id);
              }}
              onRetryFrame={(id) => {
                void handleRetrySpriteFrame(id);
              }}
            />
          </div>

          <aside className="space-y-5">
            {mode === "auto-video" ? (
              <AutoSpritePipelinePanel
                config={auto.config}
                videoMeta={auto.videoMeta}
                currentTimestampSec={auto.currentTimestampSec}
                targetGeometry={auto.targetGeometry}
                frameCalculation={auto.frameCalculation}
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
              exportEstimate={exportEstimate}
              isSizeCalculationSuspended={isSizeCalculationSuspended}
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

        {refinerTarget ? (
          <CutoutRefinerModal
            open
            title={refinerTarget.frame.name}
            sourceBlob={refinerTarget.blob}
            originalBlob={refinerTarget.frame.sourceBlob ?? refinerTarget.frame.file}
            backdropHint={refinerTarget.frame.backdropHint}
            outputFormat="png"
            lossless
            onConfirm={async (refinedBlob) => {
              const targetId = refinerTarget.frame.id;
              const updated = await applyRefinedFrameBlob(targetId, refinedBlob);
              if (updated) {
                auto.syncRefinedLiveFrame(
                  updated.name,
                  updated.blob,
                  updated.refinePass
                );
              }
              setRefinerTarget(null);
            }}
            onCancel={() => setRefinerTarget(null)}
          />
        ) : null}
      </div>
    </ToolErrorBoundary>
  );
}
