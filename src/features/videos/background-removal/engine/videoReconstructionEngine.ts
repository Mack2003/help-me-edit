import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_LOW,
  QUALITY_MEDIUM,
  QUALITY_VERY_HIGH,
  WebMOutputFormat,
  type OutputFormat,
  type Quality,
  type VideoSample,
} from "mediabunny";
import { PROGRESS_MIN_DELTA, PROGRESS_THROTTLE_MS } from "@/config/limits";
import {
  buildVideoOutputFilename,
  mimeForVideoTarget,
  resolveVideoDimensions,
} from "@/features/videos/services/videoGeometry";
import type {
  VideoJobOptions,
  VideoProcessPayload,
  VideoProcessResult,
  VideoQualityPreset,
  VideoTargetFormat,
} from "@/features/videos/types";
import type { EngineError, ProcessingStage } from "@/types/media";
import type { VideoBackgroundDetection, VideoBgRemovalControls } from "../types/videoBg";
import {
  assertTransparentExportSupported,
  probeTransparentExportCapability,
  resolveVideoExportTarget,
} from "./videoExportEngine";
import {
  createInitialTrackingState,
  processVideoFrame,
} from "./videoFrameProcessor";

export interface VideoReconstructionCallbacks {
  onStage?: (stage: ProcessingStage, message?: string) => void;
  onProgress?: (progress: number, message?: string) => void;
}

function mapQuality(preset: VideoQualityPreset): Quality {
  switch (preset) {
    case "compact":
      return QUALITY_LOW;
    case "balanced":
      return QUALITY_MEDIUM;
    case "high":
      return QUALITY_HIGH;
    case "very-high":
      return QUALITY_VERY_HIGH;
  }
}

function createOutputFormat(format: VideoTargetFormat): OutputFormat {
  switch (format) {
    case "mp4":
      return new Mp4OutputFormat();
    case "webm":
      return new WebMOutputFormat();
    case "mkv":
      return new MkvOutputFormat();
    case "mov":
      return new MovOutputFormat();
  }
}

function parseHexColor(hex: string): string {
  const trimmed = hex.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : "#0f172a";
}

function createWorkCanvas(
  w: number,
  h: number
): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(w, h);
  }
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  return el;
}

/**
 * Reconstructs a foreground-segmented video frame-by-frame using Mediabunny
 * WebCodecs Conversion, preserving original resolution, FPS, duration, audio
 * track, and real VP9 dual-plane alpha transparency when WebM/MKV is active.
 */
export async function reconstructBackgroundRemovedVideo(
  payload: VideoProcessPayload & {
    preferWebGpu: boolean;
    detectedBg?: VideoBackgroundDetection;
    bgControls?: VideoBgRemovalControls;
  },
  callbacks: VideoReconstructionCallbacks,
  signal: AbortSignal
): Promise<VideoProcessResult> {
  const { file, sanitizedName, eligibility, options, preferWebGpu } = payload;
  const exportTarget = resolveVideoExportTarget(options.targetFormat, options.bgStyle);

  if (exportTarget.keepAlpha) {
    const cap = await probeTransparentExportCapability();
    assertTransparentExportSupported(cap);
  }

  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });

  const target = new BufferTarget();
  const output = new Output({
    format: createOutputFormat(exportTarget.format),
    target,
  });

  let workCanvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  let workCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  let fgCanvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  let fgCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  let blurCanvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  let blurCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  let fgImageData: ImageData | null = null;
  let conversion: Conversion | null = null;
  let trackingState = createInitialTrackingState();

  const handleAbort = () => {
    conversion?.cancel().catch(() => {});
  };
  signal.addEventListener("abort", handleAbort, { once: true });

  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) {
      throw {
        code: "CORRUPTED_MEDIA",
        message: "No video stream found inside file.",
        recoverable: false,
      } satisfies EngineError;
    }

    const [origW, origH, durationSec] = await Promise.all([
      videoTrack.getDisplayWidth(),
      videoTrack.getDisplayHeight(),
      input.computeDuration().catch(() => eligibility?.durationSec ?? 0),
    ]);

    const resolvedDims = resolveVideoDimensions(origW, origH, options as VideoJobOptions);
    workCanvas = createWorkCanvas(resolvedDims.width, resolvedDims.height);
    workCtx = workCanvas.getContext("2d", { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    fgCanvas = createWorkCanvas(resolvedDims.width, resolvedDims.height);
    fgCtx = fgCanvas.getContext("2d", { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    blurCanvas = createWorkCanvas(resolvedDims.width, resolvedDims.height);
    blurCtx = blurCanvas.getContext("2d") as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;

    if (!workCtx || !fgCtx) {
      throw {
        code: "CODEC_UNAVAILABLE",
        message: "2D Canvas context unavailable for frame compositing.",
        recoverable: false,
      } satisfies EngineError;
    }

    const bgInfo: VideoBackgroundDetection = payload.detectedBg ?? {
      backgroundType: "complex",
      dominantRgb: [0, 0, 0],
      dominantHex: "#000000",
      uniformity: 0,
      lightingVariation: 0.2,
      recommendedMethod: "ai",
      reasoning: "Defaulting to general object segmentation.",
    };

    const controls: VideoBgRemovalControls = payload.bgControls ?? {
      removalMethod: "auto",
      qualityPreference: "balanced",
      chromaColorMode: "auto",
      chromaCustomHex: "#18b832",
      chromaTolerance: 44,
      chromaSoftness: 32,
      edgeRefinement: 72,
      edgeFeathering: 20,
      spillSuppression: 68,
    };

    const solidHex = parseHexColor(options.bgColor);
    trackingState = createInitialTrackingState();
    let modelReadyReported = false;

    callbacks.onStage?.("loading-engine", "Preparing foreground segmentation model...");
    callbacks.onProgress?.(6, "Preparing AI segmentation & tracker...");

    const processFrame = async (sample: VideoSample) => {
      try {
        if (signal.aborted) {
          throw new DOMException("Job cancelled", "AbortError");
        }
        if (!workCanvas || !workCtx || !fgCanvas || !fgCtx) {
          return sample;
        }

        const w = workCanvas.width;
        const h = workCanvas.height;
        workCtx.clearRect(0, 0, w, h);
        sample.draw(workCtx, 0, 0, w, h);

        const srcData = workCtx.getImageData(0, 0, w, h).data;
        const frameOut = await processVideoFrame(
          srcData,
          w,
          h,
          bgInfo,
          controls,
          trackingState,
          preferWebGpu,
          !modelReadyReported
            ? (pct, msg) => {
                callbacks.onProgress?.(Math.min(20, 6 + Math.round(pct * 0.14)), msg);
              }
            : undefined
        );
        modelReadyReported = true;
        trackingState = frameOut.trackingState;

        if (!fgImageData || fgImageData.width !== w || fgImageData.height !== h) {
          fgImageData = new ImageData(w, h);
        }
        fgImageData.data.set(frameOut.rgba);
        fgCtx.putImageData(fgImageData, 0, 0);

        if (exportTarget.keepAlpha) {
          return fgCanvas;
        }

        if (options.bgStyle === "blur" && blurCanvas && blurCtx) {
          blurCtx.clearRect(0, 0, w, h);
          blurCtx.save();
          blurCtx.filter = "blur(14px)";
          blurCtx.drawImage(workCanvas as unknown as CanvasImageSource, 0, 0, w, h);
          blurCtx.restore();
          blurCtx.drawImage(fgCanvas as unknown as CanvasImageSource, 0, 0, w, h);
          return blurCanvas;
        }

        workCtx.save();
        workCtx.fillStyle = solidHex;
        workCtx.fillRect(0, 0, w, h);
        workCtx.restore();
        workCtx.drawImage(fgCanvas as unknown as CanvasImageSource, 0, 0, w, h);
        return workCanvas;
      } finally {
        sample.close();
      }
    };

    callbacks.onStage?.("processing", "Initializing WebCodecs pipeline...");

    conversion = await Conversion.init({
      input,
      output,
      showWarnings: false,
      video: {
        ...(resolvedDims.resized
          ? { width: resolvedDims.width, height: resolvedDims.height, fit: "contain" }
          : {}),
        ...(options.fps !== "original" ? { frameRate: options.fps } : {}),
        ...(exportTarget.keepAlpha ? { codec: "vp9", alpha: "keep" } : {}),
        quality: mapQuality(options.qualityPreset),
        forceTranscode: true,
        process: processFrame,
        processedWidth: resolvedDims.width,
        processedHeight: resolvedDims.height,
      },
      audio: options.audioMode === "mute" ? { discard: true } : {},
    });

    if (!conversion.isValid) {
      const reasons = conversion.discardedTracks
        .map((d) => `${d.track.type}: ${d.reason}`)
        .join(", ");
      throw {
        code: "CODEC_UNAVAILABLE",
        message: `WebCodecs cannot output ${exportTarget.format.toUpperCase()} (${reasons || "unsupported track configuration"}).`,
        recoverable: true,
        suggestion: "Try switching target container or background replacement style.",
      } satisfies EngineError;
    }

    let lastProgressAt = 0;
    let lastProgressVal = -1;
    conversion.onProgress = (ratio: number) => {
      const pct = Math.max(20, Math.min(98, Math.round(20 + ratio * 78)));
      const now = Date.now();
      if (
        now - lastProgressAt >= PROGRESS_THROTTLE_MS ||
        pct - lastProgressVal >= PROGRESS_MIN_DELTA
      ) {
        lastProgressAt = now;
        lastProgressVal = pct;
        callbacks.onProgress?.(pct, `Segmenting, refining & encoding (${pct}%)...`);
      }
    };

    await conversion.execute();

    const rawBuffer = target.buffer;
    if (!rawBuffer) {
      throw {
        code: "UNKNOWN_ERROR",
        message: "Video output buffer was empty.",
        recoverable: true,
      } satisfies EngineError;
    }

    const blob = new Blob([rawBuffer], { type: mimeForVideoTarget(exportTarget.format) });
    callbacks.onProgress?.(100, "Completed");

    return {
      blob,
      outputFormat: exportTarget.format,
      outputName: buildVideoOutputFilename(sanitizedName, exportTarget.format, "remove-bg"),
      width: resolvedDims.width,
      height: resolvedDims.height,
      durationSec,
      usedFallbackEngine: "mediabunny-webcodecs",
    };
  } catch (err) {
    if (
      err instanceof ConversionCanceledError ||
      signal.aborted ||
      (err instanceof DOMException && err.name === "AbortError")
    ) {
      throw new DOMException("Job cancelled", "AbortError");
    }
    throw err;
  } finally {
    signal.removeEventListener("abort", handleAbort);
    trackingState.prevLuma = null;
    trackingState.prevRgba = null;
    trackingState.prevMask = null;
    trackingState.prevEdgeAlpha = null;
    trackingState.lastKeyMask = null;
    fgImageData = null;
    input.dispose();
  }
}
