import { sanitizeFilename } from "@/lib/archive/sanitizeFilename";
import {
  extractPerimeterBgPalette,
  redmeanDistance,
} from "@/lib/background-removal/maskMath";
import type { FrameTransformConfig } from "@/lib/media/frameTransform";
import { sortItemsByFilenameSerial } from "@/lib/media/spriteSheet";
import {
  computeExtractionTimestamps,
  extractFramesFromVideo,
  MAX_SAFE_EXTRACTED_FRAMES,
  type RawExtractedFrameOutput,
} from "@/features/frame-extractor/services/frameExtractorEngine";
import type {
  FrameExtractionOptions,
  VideoSourceMetadata,
} from "@/features/frame-extractor/types";
import type { BackdropHint } from "@/features/images/background-removal/types/background-removal";
import { ImageProcessingEngine } from "@/features/images/services/imageEngine";
import { DEFAULT_IMAGE_OPTIONS } from "@/features/images/types";

export type AutoSpritePortionMode = "full" | "custom" | "fixed-window";

export interface AutoSpriteConfig {
  // Step 1: Frame Size & Crop Geometry (Square 1:1 by default for sprites)
  transform: FrameTransformConfig;

  // Step 2: Video Portion Selection, Extraction Cadence & Uniform Naming
  portionMode?: AutoSpritePortionMode;
  fixedWindowSec?: number;
  framesPerSecond: number;
  startSec: number;
  endSec: number;
  maxFramesLimit: number;
  filenamePrefix: string;
  appendToExisting?: boolean;

  // Step 3: Background Removal
  removeBackground: boolean;
}

export const DEFAULT_AUTO_SPRITE_CONFIG: AutoSpriteConfig = {
  transform: {
    preset: "square",
    fitMode: "crop",
    maxEdgePx: 512,
    focusX: 0.5,
    focusY: 0.5,
    padColor: "transparent",
  },
  portionMode: "full",
  fixedWindowSec: 1.0,
  framesPerSecond: 4,
  startSec: 0,
  endSec: 0,
  maxFramesLimit: 24,
  filenamePrefix: "sprite_frame",
  appendToExisting: false,
  removeBackground: true,
};

export type AutoSpriteStage =
  | "idle"
  | "cropping-extracting"
  | "removing-bg"
  | "packing"
  | "completed"
  | "cancelled"
  | "failed";

export interface AutoSpriteProgressState {
  stage: AutoSpriteStage;
  progress: number;
  currentFrame: number;
  totalFrames: number;
  message: string;
}

export type AutoSpriteFrameStatus =
  | "extracted"
  | "removing-bg"
  | "cutout-ready";

export interface AutoSpriteFrameEvent {
  index: number;
  name: string;
  timestampSec: number;
  status: AutoSpriteFrameStatus;
  progress: number;
  rawBlob: Blob;
  cutoutBlob?: Blob;
  backdropHint?: BackdropHint;
}

export interface AutoSpritePipelineCallbacks {
  onProgress: (state: AutoSpriteProgressState) => void;
  onFrameEvent?: (event: AutoSpriteFrameEvent) => void;
  onSheetFrameSynced?: (frame: {
    name: string;
    blob: Blob;
    groupName?: string;
    sourceBlob?: Blob;
    backdropHint?: BackdropHint;
  }) => Promise<void> | void;
}

/**
 * Produces a deterministic, uniform serial-numbered sprite filename
 * (`<prefix>_0001_0-25s.png`) guaranteed to sort serially inside Sprite Sheet Studio.
 */
export function formatUniformSpriteFrameName(
  prefix: string,
  index: number,
  timestampSec: number
): string {
  const safePrefix =
    sanitizeFilename(prefix || "sprite_frame")
      .replace(/\.[^.]+$/, "")
      .replace(/\s+/g, "_") || "sprite_frame";
  const seq = String(Math.max(1, Math.round(index))).padStart(4, "0");
  const ts = Math.max(0, timestampSec).toFixed(2).replace(".", "-");
  return `${safePrefix}_${seq}_${ts}s.png`;
}

export interface AutoSpriteFrameCalculation {
  selectedSeconds: number;
  calculatedFrames: number;
  effectiveMaxFrames: number;
  isAtSafeCeiling: boolean;
}

/**
 * Computes the selected clip duration in seconds and exact calculated frame count
 * for a given FPS + trim window, returning the auto-synced Max Frames value.
 */
export function calculateAutoSpriteFrameEstimate(
  durationSec: number,
  config: Pick<AutoSpriteConfig, "framesPerSecond" | "startSec" | "endSec" | "maxFramesLimit">
): AutoSpriteFrameCalculation {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return {
      selectedSeconds: 0,
      calculatedFrames: 0,
      effectiveMaxFrames: Math.max(
        1,
        Math.min(MAX_SAFE_EXTRACTED_FRAMES, config.maxFramesLimit || 24)
      ),
      isAtSafeCeiling: false,
    };
  }

  const safeStart = Math.max(0, Math.min(durationSec, config.startSec));
  const rawEnd = config.endSec > safeStart ? config.endSec : durationSec;
  const safeEnd = Math.max(safeStart, Math.min(durationSec, rawEnd));
  const selectedSeconds = Math.max(0, Number((safeEnd - safeStart).toFixed(2)));

  const fps = Math.max(0.1, Math.min(60, config.framesPerSecond || 1));
  const rawStepCount = Math.floor((safeEnd - safeStart + 1e-6) * fps) + 1;

  const calculatedTimestamps = computeExtractionTimestamps(durationSec, {
    cadenceMode: "fps",
    framesPerSecond: config.framesPerSecond,
    startSec: safeStart,
    endSec: safeEnd,
    currentTimestampSec: 0,
    maxFramesLimit: MAX_SAFE_EXTRACTED_FRAMES,
  });

  const calculatedFrames = calculatedTimestamps.length;
  const effectiveMaxFrames = Math.max(
    1,
    Math.min(MAX_SAFE_EXTRACTED_FRAMES, calculatedFrames)
  );

  return {
    selectedSeconds,
    calculatedFrames,
    effectiveMaxFrames,
    isAtSafeCeiling: rawStepCount > MAX_SAFE_EXTRACTED_FRAMES,
  };
}

async function detectClipBackdropHint(
  blobs: ReadonlyArray<Blob>
): Promise<BackdropHint | undefined> {
  if (blobs.length === 0 || typeof createImageBitmap !== "function") {
    return undefined;
  }

  const sampleIndices = Array.from(
    new Set([
      0,
      Math.floor(blobs.length * 0.25),
      Math.floor(blobs.length * 0.5),
      Math.floor(blobs.length * 0.8),
    ])
  ).filter((idx) => idx >= 0 && idx < blobs.length);

  const size = 64;
  const canvas =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(size, size)
      : (() => {
          const el = document.createElement("canvas");
          el.width = size;
          el.height = size;
          return el;
        })();
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) return undefined;

  const candidates: Array<[number, number, number]> = [];
  for (const idx of sampleIndices) {
    try {
      const bitmap = await createImageBitmap(blobs[idx]!);
      try {
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(bitmap, 0, 0, size, size);
        const rgba = ctx.getImageData(0, 0, size, size).data;
        const palette = extractPerimeterBgPalette(rgba, size, size, 3);
        for (const rgb of palette) {
          candidates.push(rgb);
        }
      } finally {
        bitmap.close();
      }
    } catch {
      // Skip unreadable frame sample gracefully
    }
  }

  if (candidates.length === 0) return undefined;

  // Pick the tightest dominant backdrop color across sampled frames
  let bestRgb: [number, number, number] = candidates[0]!;
  let bestScore = -1;
  for (const c of candidates) {
    const [r, g, b] = c;
    const isGreen = g > 75 && g > r * 1.22 && g > b * 1.22;
    const isBlue = b > 75 && b > r * 1.22 && b > g * 1.16;
    let matches = 0;
    for (const o of candidates) {
      if (redmeanDistance(r, g, b, o[0], o[1], o[2]) <= 48) {
        matches++;
      }
    }
    const bonus = isGreen || isBlue ? 1.5 : 1;
    const score = matches * bonus;
    if (score > bestScore) {
      bestScore = score;
      bestRgb = c;
    }
  }

  const [r, g, b] = bestRgb;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const chromaSpan = Math.max(r, g, b) - Math.min(r, g, b);
  let backdropType: BackdropHint["backdropType"] = "solid";
  if (g > 75 && g > r * 1.22 && g > b * 1.22) {
    backdropType = "green-screen";
  } else if (b > 75 && b > r * 1.22 && b > g * 1.16) {
    backdropType = "blue-screen";
  } else if (luma >= 0.88 && chromaSpan <= 28) {
    backdropType = "white";
  } else if (luma <= 0.13 && chromaSpan <= 28) {
    backdropType = "black";
  } else if (bestScore < 2) {
    return undefined;
  }

  return {
    backdropType,
    dominantBorderRgb: bestRgb,
  };
}

/**
 * Executes the end-to-end automated pipeline:
 * 1) Crop video to selected frame size/aspect (e.g., 1:1 square) & extract frames as PNG
 * 2) Remove background from each cropped frame via reusable ImageProcessingEngine worker
 * 3) Assign uniform serial filenames & arrange cleanly via sortItemsByFilenameSerial
 */
export async function runAutoSpritePipeline(
  videoMeta: VideoSourceMetadata,
  config: AutoSpriteConfig,
  preferWebGpu: boolean,
  imageEngine: ImageProcessingEngine,
  signal: AbortSignal,
  callbacksOrOnProgress:
    | AutoSpritePipelineCallbacks
    | ((state: AutoSpriteProgressState) => void)
): Promise<Array<{ name: string; blob: Blob }>> {
  const callbacks: AutoSpritePipelineCallbacks =
    typeof callbacksOrOnProgress === "function"
      ? { onProgress: callbacksOrOnProgress }
      : callbacksOrOnProgress;
  const { onProgress, onFrameEvent, onSheetFrameSynced } = callbacks;

  if (signal.aborted) {
    throw new DOMException("Pipeline aborted", "AbortError");
  }

  const clipGroupName =
    config.filenamePrefix.trim().replace(/\s+/g, "_") || "sprite_frame";

  // Serialize incremental Sprite Sheet frame syncs in strict arrival order
  let syncChain = Promise.resolve();
  const enqueueSheetSync = (frame: {
    name: string;
    blob: Blob;
    groupName?: string;
    sourceBlob?: Blob;
    backdropHint?: BackdropHint;
  }) => {
    if (!onSheetFrameSynced) return;
    syncChain = syncChain.then(async () => {
      if (!signal.aborted) {
        await onSheetFrameSynced(frame);
      }
    });
  };

  // Stage 1: Trim Video Range, Crop Aspect Geometry & Extract Raw Frames
  const extractOpts: FrameExtractionOptions = {
    cadenceMode: "fps",
    framesPerSecond: config.framesPerSecond,
    startSec: config.startSec,
    endSec: config.endSec,
    currentTimestampSec: 0,
    maxFramesLimit: config.maxFramesLimit,
    transform: config.transform,
    outputFormat: "png",
    quality: 100,
    lossless: true,
  };

  onProgress({
    stage: "cropping-extracting",
    progress: 3,
    currentFrame: 0,
    totalFrames: 0,
    message: "Trimming range & extracting cropped frames...",
  });

  const extracted: RawExtractedFrameOutput[] = await extractFramesFromVideo(
    videoMeta,
    extractOpts,
    signal,
    {
      onFrameReady: (raw) => {
        const uniformName = formatUniformSpriteFrameName(
          config.filenamePrefix,
          raw.index,
          raw.timestampSec
        );
        onFrameEvent?.({
          index: raw.index,
          name: uniformName,
          timestampSec: raw.timestampSec,
          status: "extracted",
          progress: config.removeBackground ? 0 : 100,
          rawBlob: raw.blob,
        });
        enqueueSheetSync({
          name: uniformName,
          blob: raw.blob,
          groupName: clipGroupName,
          sourceBlob: raw.blob,
        });
      },
      onProgress: (done, total, pct, msg) => {
        const mappedPct = config.removeBackground
          ? Math.max(4, Math.min(40, Math.round(pct * 0.4)))
          : Math.max(4, Math.min(92, pct));
        onProgress({
          stage: "cropping-extracting",
          progress: mappedPct,
          currentFrame: done,
          totalFrames: total,
          message: msg,
        });
      },
    }
  );

  if (extracted.length === 0) {
    throw new Error("No video frames could be extracted for the sprite sheet.");
  }

  await syncChain;

  const uniformed = extracted.map((item, i) => ({
    index: i + 1,
    timestampSec: item.timestampSec,
    name: formatUniformSpriteFrameName(
      config.filenamePrefix,
      i + 1,
      item.timestampSec
    ),
    blob: item.blob,
  }));

  if (!config.removeBackground) {
    onProgress({
      stage: "packing",
      progress: 96,
      currentFrame: uniformed.length,
      totalFrames: uniformed.length,
      message: "Arranging frames serially & updating Sprite Sheet...",
    });
    return sortItemsByFilenameSerial(
      uniformed.map((u) => ({ name: u.name, blob: u.blob })),
      (f) => f.name
    ).items;
  }

  // Stage 2: Establish clip-level backdrop consensus across early/mid/late frames
  // so edge-grazed frames inherit exact screen color rather than misrouting to portrait AI.
  const clipBackdropHint = await detectClipBackdropHint(
    uniformed.map((u) => u.blob)
  );

  // Per-Frame AI Background Removal with live frame progress & live sheet update
  const cutoutFrames: Array<{ name: string; blob: Blob }> = [];
  const total = uniformed.length;

  for (let i = 0; i < total; i += 1) {
    if (signal.aborted) {
      throw new DOMException("Pipeline aborted", "AbortError");
    }

    const entry = uniformed[i]!;
    const frameFile = new File([entry.blob], entry.name, { type: "image/png" });
    const basePct = 40 + Math.round((i / total) * 54);

    onFrameEvent?.({
      index: entry.index,
      name: entry.name,
      timestampSec: entry.timestampSec,
      status: "removing-bg",
      progress: 5,
      rawBlob: entry.blob,
      backdropHint: clipBackdropHint,
    });

    onProgress({
      stage: "removing-bg",
      progress: basePct,
      currentFrame: i + 1,
      totalFrames: total,
      message: `Removing background from ${entry.name} (${i + 1}/${total})...`,
    });

    const jobId = `autosprite-bg-${Date.now()}-${i}`;
    const result = await imageEngine.enqueueJob(
      jobId,
      {
        file: frameFile,
        sourceFormat: "png",
        sanitizedName: entry.name,
        preferWebGpu,
        options: {
          ...DEFAULT_IMAGE_OPTIONS,
          mode: "remove-bg",
          targetFormat: "png",
          lossless: true,
          resizeMode: "original",
          backgroundFill: "transparent",
          backdropHint: clipBackdropHint,
        },
      },
      {
        onProgress: (framePct) => {
          const clampedFramePct = Math.max(5, Math.min(99, Math.round(framePct)));
          const blended = 40 + Math.round(((i + clampedFramePct / 100) / total) * 54);
          onFrameEvent?.({
            index: entry.index,
            name: entry.name,
            timestampSec: entry.timestampSec,
            status: "removing-bg",
            progress: clampedFramePct,
            rawBlob: entry.blob,
          });
          onProgress({
            stage: "removing-bg",
            progress: Math.min(94, blended),
            currentFrame: i + 1,
            totalFrames: total,
            message: `Removing background (${i + 1}/${total}) — ${clampedFramePct}%`,
          });
        },
      }
    );

    const transparentBlob = new Blob([result.buffer], { type: result.outputMime });
    cutoutFrames.push({
      name: entry.name,
      blob: transparentBlob,
    });

    onFrameEvent?.({
      index: entry.index,
      name: entry.name,
      timestampSec: entry.timestampSec,
      status: "cutout-ready",
      progress: 100,
      rawBlob: entry.blob,
      cutoutBlob: transparentBlob,
      backdropHint: clipBackdropHint,
    });

    await onSheetFrameSynced?.({
      name: entry.name,
      blob: transparentBlob,
      groupName: clipGroupName,
      sourceBlob: entry.blob,
      backdropHint: clipBackdropHint,
    });
  }

  onProgress({
    stage: "packing",
    progress: 97,
    currentFrame: total,
    totalFrames: total,
    message: "Finalizing serial arrangement & updating Sprite Sheet...",
  });

  return sortItemsByFilenameSerial(cutoutFrames, (f) => f.name).items;
}
