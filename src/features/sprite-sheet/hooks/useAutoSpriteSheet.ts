"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import type { BackdropHint } from "@/features/images/background-removal/types/background-removal";
import {
  computeExtractionTimestamps,
  probeVideoForExtraction,
} from "@/features/frame-extractor/services/frameExtractorEngine";
import type { VideoSourceMetadata } from "@/features/frame-extractor/types";
import { ImageProcessingEngine } from "@/features/images/services/imageEngine";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import {
  computeFrameGeometry,
  type FrameTransformConfig,
} from "@/lib/media/frameTransform";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import {
  calculateAutoSpriteFrameEstimate,
  DEFAULT_AUTO_SPRITE_CONFIG,
  runAutoSpritePipeline,
  type AutoSpriteConfig,
  type AutoSpriteFrameEvent,
  type AutoSpriteFrameStatus,
  type AutoSpriteProgressState,
} from "../services/autoSpritePipeline";

const RECALC_MAX_FRAMES_KEYS: ReadonlyArray<keyof AutoSpriteConfig> = [
  "framesPerSecond",
  "startSec",
  "endSec",
  "portionMode",
  "fixedWindowSec",
];

export interface AutoSpriteLiveFrame {
  index: number;
  name: string;
  timestampSec: number;
  status: AutoSpriteFrameStatus;
  progress: number;
  previewUrl: string;
  refinePass?: number;
}

export interface AutoSpriteSheetBridge {
  onClearSheet?: () => void;
  onSyncFrame?: (frame: {
    name: string;
    blob: Blob;
    groupName?: string;
    sourceBlob?: Blob;
    backdropHint?: BackdropHint;
  }) => Promise<void> | void;
  onFinalizeSerial?: (frames: ReadonlyArray<{ name: string; groupName?: string }>) => void;
  onFramesGenerated: (
    frames: ReadonlyArray<{ name: string; blob: Blob }>
  ) => Promise<void>;
}

export function useAutoSpriteSheet(bridge: AutoSpriteSheetBridge) {
  const { onClearSheet, onSyncFrame, onFinalizeSerial, onFramesGenerated } = bridge;
  const [config, setConfig] = React.useState<AutoSpriteConfig>(
    DEFAULT_AUTO_SPRITE_CONFIG
  );
  const [videoMeta, setVideoMeta] = React.useState<VideoSourceMetadata | null>(
    null
  );
  const [currentTimestampSec, setCurrentTimestampSec] = React.useState(0);
  const [progressState, setProgressState] = React.useState<AutoSpriteProgressState>({
    stage: "idle",
    progress: 0,
    currentFrame: 0,
    totalFrames: 0,
    message: "",
  });
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isProbing, setIsProbing] = React.useState(false);
  const [liveFrames, setLiveFrames] = React.useState<AutoSpriteLiveFrame[]>([]);
  const [selectedLiveFrameName, setSelectedLiveFrameName] = React.useState<string | null>(null);

  const registryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const liveRegistryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const imageEngineRef = React.useRef<ImageProcessingEngine | null>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);

  const getRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!registryRef.current) {
      registryRef.current = new ObjectUrlRegistry();
    }
    return registryRef.current;
  }, []);

  const getLiveRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!liveRegistryRef.current) {
      liveRegistryRef.current = new ObjectUrlRegistry();
    }
    return liveRegistryRef.current;
  }, []);

  React.useEffect(() => {
    const registry = getRegistry();
    const liveRegistry = getLiveRegistry();
    return () => {
      abortControllerRef.current?.abort();
      imageEngineRef.current?.dispose();
      imageEngineRef.current = null;
      registry.revokeAll();
      liveRegistry.revokeAll();
    };
  }, [getRegistry, getLiveRegistry]);

  const updateConfig = React.useCallback(
    (patch: Partial<AutoSpriteConfig>) => {
      const durationSec = videoMeta?.durationSec ?? 0;
      setConfig((prev) => {
        const next: AutoSpriteConfig = { ...prev, ...patch };
        const shouldSyncMax =
          durationSec > 0 &&
          !("maxFramesLimit" in patch) &&
          RECALC_MAX_FRAMES_KEYS.some((key) => key in patch);
        if (shouldSyncMax) {
          const calc = calculateAutoSpriteFrameEstimate(durationSec, next);
          next.maxFramesLimit = calc.effectiveMaxFrames;
        }
        return next;
      });
    },
    [videoMeta?.durationSec]
  );

  const updateTransform = React.useCallback(
    (patch: Partial<FrameTransformConfig>) => {
      setConfig((prev) => ({
        ...prev,
        transform: { ...prev.transform, ...patch },
      }));
    },
    []
  );

  const loadVideoFile = React.useCallback(
    async (files: File[]) => {
      const file = files[0];
      if (!file) return;

      abortControllerRef.current?.abort();
      const validation = await validateMediaFile(file, ["video"]);
      if (!validation.ok) {
        setRejections((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            fileName: validation.fileName,
            error: validation.error,
          },
        ]);
        return;
      }

      const registry = getRegistry();
      registry.revokeAll();
      setIsProbing(true);
      setErrorMessage(null);
      setProgressState({
        stage: "idle",
        progress: 0,
        currentFrame: 0,
        totalFrames: 0,
        message: "Inspecting uploaded video...",
      });

      try {
        const previewUrl = registry.create(file);
        const meta = await probeVideoForExtraction(
          file,
          validation.file.sanitizedName,
          previewUrl
        );
        setVideoMeta(meta);
        setCurrentTimestampSec(0);
        setConfig((prev) => {
          const next: AutoSpriteConfig = {
            ...prev,
            startSec: 0,
            endSec: Number(meta.durationSec.toFixed(2)),
          };
          const calc = calculateAutoSpriteFrameEstimate(meta.durationSec, next);
          return {
            ...next,
            maxFramesLimit: calc.effectiveMaxFrames,
          };
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to inspect uploaded video."
        );
      } finally {
        setIsProbing(false);
      }
    },
    [getRegistry]
  );

  const getImageEngine = React.useCallback((): ImageProcessingEngine => {
    if (!imageEngineRef.current) {
      const hw =
        typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
      imageEngineRef.current = new ImageProcessingEngine(hw);
    }
    return imageEngineRef.current;
  }, []);

  const handleFrameEvent = React.useCallback(
    (event: AutoSpriteFrameEvent) => {
      const liveRegistry = getLiveRegistry();
      setLiveFrames((prev) => {
        const idx = prev.findIndex((item) => item.name === event.name);
        if (idx < 0) {
          const previewUrl = liveRegistry.create(event.cutoutBlob ?? event.rawBlob);
          return [
            ...prev,
            {
              index: event.index,
              name: event.name,
              timestampSec: event.timestampSec,
              status: event.status,
              progress: event.progress,
              previewUrl,
            },
          ];
        }
        const existing = prev[idx]!;
        let nextUrl = existing.previewUrl;
        if (event.cutoutBlob) {
          const freshUrl = liveRegistry.create(event.cutoutBlob);
          liveRegistry.revoke(existing.previewUrl);
          nextUrl = freshUrl;
        }
        const next = [...prev];
        next[idx] = {
          ...existing,
          status: event.status,
          progress: event.progress,
          previewUrl: nextUrl,
        };
        return next;
      });
    },
    [getLiveRegistry]
  );

  const syncRefinedLiveFrame = React.useCallback(
    (name: string, refinedBlob: Blob, refinePass: number) => {
      const liveRegistry = getLiveRegistry();
      setLiveFrames((prev) =>
        prev.map((item) => {
          if (item.name !== name) return item;
          const freshUrl = liveRegistry.create(refinedBlob);
          liveRegistry.revoke(item.previewUrl);
          return {
            ...item,
            status: "cutout-ready",
            progress: 100,
            previewUrl: freshUrl,
            refinePass,
          };
        })
      );
    },
    [getLiveRegistry]
  );

  const setTrimRange = React.useCallback(
    (startSec: number, endSec: number) => {
      const dur = videoMeta?.durationSec ?? endSec;
      const safeStart = Math.max(0, Math.min(dur, Number(startSec.toFixed(2))));
      const safeEnd = Math.max(safeStart, Math.min(dur, Number(endSec.toFixed(2))));
      const isFull = safeStart <= 0.01 && Math.abs(safeEnd - dur) <= 0.04;
      setConfig((prev) => {
        const next: AutoSpriteConfig = {
          ...prev,
          portionMode: isFull ? "full" : "custom",
          startSec: safeStart,
          endSec: safeEnd,
        };
        if (dur > 0) {
          const calc = calculateAutoSpriteFrameEstimate(dur, next);
          next.maxFramesLimit = calc.effectiveMaxFrames;
        }
        return next;
      });
    },
    [videoMeta?.durationSec]
  );

  const runPipeline = React.useCallback(async () => {
    if (!videoMeta) return;
    abortControllerRef.current?.abort();
    const ac = new AbortController();
    abortControllerRef.current = ac;
    setErrorMessage(null);
    getLiveRegistry().revokeAll();
    setLiveFrames([]);
    setSelectedLiveFrameName(null);
    if (!config.appendToExisting) {
      onClearSheet?.();
    }

    try {
      const caps = await probeCapabilities();
      const engine = getImageEngine();
      const frames = await runAutoSpritePipeline(
        videoMeta,
        config,
        caps.webGpu,
        engine,
        ac.signal,
        {
          onProgress: setProgressState,
          onFrameEvent: handleFrameEvent,
          onSheetFrameSynced: onSyncFrame,
        }
      );

      if (ac.signal.aborted) {
        throw new DOMException("Pipeline aborted", "AbortError");
      }

      if (onSyncFrame) {
        const clipName =
          config.filenamePrefix.trim().replace(/\s+/g, "_") || "sprite_frame";
        onFinalizeSerial?.(frames.map((f) => ({ name: f.name, groupName: clipName })));
      } else {
        await onFramesGenerated(frames);
      }
      setProgressState({
        stage: "completed",
        progress: 100,
        currentFrame: frames.length,
        totalFrames: frames.length,
        message: `Generated ${frames.length} ${
          config.removeBackground ? "transparent cutout " : ""
        }sprite frames in sequence.`,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setProgressState({
          stage: "cancelled",
          progress: 0,
          currentFrame: 0,
          totalFrames: 0,
          message: "Auto Sprite Sheet pipeline cancelled.",
        });
        return;
      }
      setProgressState({
        stage: "failed",
        progress: 0,
        currentFrame: 0,
        totalFrames: 0,
        message: "",
      });
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
          ? `${String((err as { message: unknown }).message)}${
              "suggestion" in err && (err as { suggestion?: unknown }).suggestion
                ? ` (${String((err as { suggestion: unknown }).suggestion)})`
                : ""
            }`
          : "Unexpected error in Auto Sprite Sheet generation.";
      setErrorMessage(msg);
    } finally {
      if (abortControllerRef.current === ac) {
        abortControllerRef.current = null;
      }
    }
  }, [
    videoMeta,
    config,
    getImageEngine,
    getLiveRegistry,
    handleFrameEvent,
    onClearSheet,
    onSyncFrame,
    onFinalizeSerial,
    onFramesGenerated,
  ]);

  const cancelPipeline = React.useCallback(() => {
    abortControllerRef.current?.abort();
    imageEngineRef.current?.cancelAll();
  }, []);

  const resetVideo = React.useCallback(() => {
    abortControllerRef.current?.abort();
    getRegistry().revokeAll();
    getLiveRegistry().revokeAll();
    setVideoMeta(null);
    setLiveFrames([]);
    setErrorMessage(null);
    setProgressState({
      stage: "idle",
      progress: 0,
      currentFrame: 0,
      totalFrames: 0,
      message: "",
    });
  }, [getRegistry, getLiveRegistry]);

  const frameCalculation = React.useMemo(
    () => calculateAutoSpriteFrameEstimate(videoMeta?.durationSec ?? 0, config),
    [videoMeta?.durationSec, config]
  );

  const estimatedFrameCount = videoMeta
    ? computeExtractionTimestamps(videoMeta.durationSec, {
        cadenceMode: "fps",
        framesPerSecond: config.framesPerSecond,
        startSec: config.startSec,
        endSec: config.endSec,
        currentTimestampSec: 0,
        maxFramesLimit: config.maxFramesLimit,
      }).length
    : 0;

  const targetGeometry = videoMeta
    ? computeFrameGeometry(videoMeta.width, videoMeta.height, config.transform)
    : null;

  return {
    config,
    updateConfig,
    updateTransform,
    setTrimRange,
    videoMeta,
    currentTimestampSec,
    setCurrentTimestampSec,
    progressState,
    liveFrames,
    selectedLiveFrameName,
    setSelectedLiveFrameName,
    syncRefinedLiveFrame,
    errorMessage,
    rejections,
    dismissRejection: (id: string) =>
      setRejections((prev) => prev.filter((r) => r.id !== id)),
    dismissAllRejections: () => setRejections([]),
    isProbing,
    isRunning:
      progressState.stage === "cropping-extracting" ||
      progressState.stage === "removing-bg" ||
      progressState.stage === "packing",
    frameCalculation,
    estimatedFrameCount,
    targetGeometry,
    loadVideoFile,
    runPipeline,
    cancelPipeline,
    resetVideo,
  };
}
