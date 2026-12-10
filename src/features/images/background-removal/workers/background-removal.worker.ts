/// <reference lib="webworker" />

import { MAX_IMAGE_DIMENSION_PX, MAX_IMAGE_MEGAPIXELS } from "@/config/limits";
import {
  buildOutputFilename,
  resolveTargetDimensions,
} from "@/features/images/services/dimensions";
import type { ImageTargetFormat, ImageWorkerPayload } from "@/features/images/types";
import type { ImageFormat, ProcessingStage } from "@/types/media";
import { parseHexRgb } from "../engine/compositor";
import { executeBackgroundRemovalPipeline } from "../engine/background-removal-manager";
import type { BgStage } from "../types/background-removal";
import type { BgWorkerCommand, BgWorkerEvent, BgWorkerResult } from "./worker-messages";

const cancelledJobs = new Set<string>();

function postEvent(event: BgWorkerEvent, transfer: Transferable[] = []): void {
  self.postMessage(event, transfer);
}

function assertNotCancelled(jobId: string): void {
  if (cancelledJobs.has(jobId)) {
    throw new DOMException("Job cancelled", "AbortError");
  }
}

function mapStageToWorkerStage(stage: BgStage): ProcessingStage {
  switch (stage) {
    case "loading-model":
      return "loading-engine";
    case "preparing":
    case "analysing":
      return "decoding";
    case "encoding":
    case "completed":
      return "encoding";
    default:
      return "processing";
  }
}

function mimeForTarget(format: ImageTargetFormat): string {
  switch (format) {
    case "png":
      return "image/png";
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "avif":
      return "image/avif";
  }
}

function flattenAlphaOntoColor(imageData: ImageData, hexColor: string): ImageData {
  const [bgR, bgG, bgB] = parseHexRgb(hexColor);
  const src = imageData.data;
  const out = new Uint8ClampedArray(src.length);

  for (let i = 0; i < src.length; i += 4) {
    const a = (src[i + 3] ?? 255) / 255;
    out[i] = Math.round((src[i] ?? 0) * a + bgR * (1 - a));
    out[i + 1] = Math.round((src[i + 1] ?? 0) * a + bgG * (1 - a));
    out[i + 2] = Math.round((src[i + 2] ?? 0) * a + bgB * (1 - a));
    out[i + 3] = 255;
  }

  return new ImageData(out, imageData.width, imageData.height);
}

function enforceDimensionSafety(width: number, height: number): void {
  if (width > MAX_IMAGE_DIMENSION_PX || height > MAX_IMAGE_DIMENSION_PX) {
    throw {
      code: "DIMENSIONS_TOO_LARGE",
      message: `Image dimensions (${width}x${height}) exceed the ${MAX_IMAGE_DIMENSION_PX}px safety ceiling.`,
      recoverable: false,
    };
  }
  const megapixels = (width * height) / 1_000_000;
  if (megapixels > MAX_IMAGE_MEGAPIXELS) {
    throw {
      code: "DIMENSIONS_TOO_LARGE",
      message: `Image resolution (${megapixels.toFixed(1)} MP) exceeds the ${MAX_IMAGE_MEGAPIXELS} MP browser safety ceiling.`,
      recoverable: false,
    };
  }
}

async function decodeToImageData(
  file: File,
  sourceFormat: ImageFormat
): Promise<ImageData> {
  // Prefer browser-native ImageBitmap so EXIF Orientation metadata is applied cleanly
  if (typeof createImageBitmap === "function" && typeof OffscreenCanvas !== "undefined") {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      enforceDimensionSafety(bitmap.width, bitmap.height);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("OffscreenCanvas 2D context unavailable.");
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        err.code === "DIMENSIONS_TOO_LARGE"
      ) {
        throw err;
      }
    } finally {
      bitmap?.close();
    }
  }

  const buffer = await file.arrayBuffer();
  let decoded: ImageData | null = null;

  try {
    switch (sourceFormat) {
      case "avif": {
        const { decode } = await import("@jsquash/avif");
        decoded = await decode(buffer);
        break;
      }
      case "webp": {
        const { decode } = await import("@jsquash/webp");
        decoded = await decode(buffer);
        break;
      }
      case "jpeg": {
        const { decode } = await import("@jsquash/jpeg");
        decoded = await decode(buffer);
        break;
      }
      case "png": {
        const { decode } = await import("@jsquash/png");
        decoded = await decode(buffer);
        break;
      }
      default:
        throw {
          code: "UNSUPPORTED_FORMAT",
          message: `Decoder unavailable for ${sourceFormat.toUpperCase()} in this browser.`,
          recoverable: false,
        };
    }
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err) throw err;
    throw {
      code: "CORRUPTED_MEDIA",
      message: "The image file appears corrupted or uses an unsupported variant.",
      recoverable: false,
    };
  }

  if (!decoded) {
    throw {
      code: "CORRUPTED_MEDIA",
      message: "Failed to decode image bytes.",
      recoverable: false,
    };
  }

  enforceDimensionSafety(decoded.width, decoded.height);
  return decoded;
}

async function encodeImageData(
  imageData: ImageData,
  targetFormat: ImageTargetFormat,
  quality: number,
  lossless: boolean
): Promise<ArrayBuffer> {
  switch (targetFormat) {
    case "avif": {
      const { encode } = await import("@jsquash/avif");
      return encode(imageData, {
        quality: lossless ? 100 : quality,
        lossless,
      });
    }
    case "webp": {
      const { encode } = await import("@jsquash/webp");
      return encode(imageData, {
        quality: lossless ? 100 : quality,
        lossless: lossless ? 1 : 0,
      });
    }
    case "jpeg": {
      const { encode } = await import("@jsquash/jpeg");
      return encode(imageData, { quality });
    }
    case "png": {
      const { encode } = await import("@jsquash/png");
      return encode(imageData);
    }
  }
}

async function processBgJob(jobId: string, payload: ImageWorkerPayload): Promise<void> {
  const { file, sourceFormat, sanitizedName, options, preferWebGpu } = payload;

  assertNotCancelled(jobId);
  postEvent({
    type: "STAGE",
    jobId,
    stage: "decoding",
    message: "Preparing image...",
  });
  postEvent({
    type: "PROGRESS",
    jobId,
    progress: 8,
    message: "Preparing image...",
  });

  const decoded = await decodeToImageData(file, sourceFormat);
  assertNotCancelled(jobId);

  const navWithMem = self.navigator as WorkerNavigator & { deviceMemory?: number };
  const pipelineResult = await executeBackgroundRemovalPipeline({
    rgba: decoded.data,
    width: decoded.width,
    height: decoded.height,
    solidBackgroundHex:
      options.backgroundFill === "solid" ? options.backgroundColor : undefined,
    backdropHint: options.backdropHint,
    refineMode: options.refineMode,
    refinePass: options.refinePass,
    device: {
      webGpu: preferWebGpu,
      deviceMemoryGb: typeof navWithMem.deviceMemory === "number" ? navWithMem.deviceMemory : null,
      hardwareConcurrency: self.navigator?.hardwareConcurrency || 4,
      crossOriginIsolated: Boolean(self.crossOriginIsolated),
    },
    shouldCancel: () => cancelledJobs.has(jobId),
    onProgress: ({ stage, progress, message }) => {
      postEvent({
        type: "STAGE",
        jobId,
        stage: mapStageToWorkerStage(stage),
        message,
      });
      postEvent({
        type: "PROGRESS",
        jobId,
        progress,
        message,
      });
    },
  });

  assertNotCancelled(jobId);

  let outImageData = new ImageData(
    new Uint8ClampedArray(pipelineResult.rgba),
    decoded.width,
    decoded.height
  );

  // Optional user resize preserves edge alpha cleanly via Lanczos3
  const targetDims = resolveTargetDimensions(decoded.width, decoded.height, options);
  if (targetDims.width !== decoded.width || targetDims.height !== decoded.height) {
    postEvent({
      type: "STAGE",
      jobId,
      stage: "processing",
      message: `Resizing cutout to ${targetDims.width}×${targetDims.height}...`,
    });
    const { default: resize } = await import("@jsquash/resize");
    outImageData = await resize(outImageData, {
      width: targetDims.width,
      height: targetDims.height,
      method: "lanczos3",
      fitMethod: options.fitMode === "stretch" ? "stretch" : "contain",
    });
    assertNotCancelled(jobId);
  }

  if (options.targetFormat === "jpeg") {
    const bgColor =
      options.backgroundFill === "solid" ? options.backgroundColor : "#ffffff";
    outImageData = flattenAlphaOntoColor(outImageData, bgColor);
  }

  postEvent({
    type: "STAGE",
    jobId,
    stage: "encoding",
    message: `Preparing ${options.targetFormat.toUpperCase()} download...`,
  });
  postEvent({
    type: "PROGRESS",
    jobId,
    progress: 95,
    message: `Preparing ${options.targetFormat.toUpperCase()} download...`,
  });

  const outputBuffer = await encodeImageData(
    outImageData,
    options.targetFormat,
    options.quality,
    options.lossless
  );
  assertNotCancelled(jobId);

  const alphaCopy = new Uint8Array(pipelineResult.alphaUint8);
  const result: BgWorkerResult = {
    buffer: outputBuffer,
    outputFormat: options.targetFormat,
    outputMime: mimeForTarget(options.targetFormat),
    outputName: buildOutputFilename(sanitizedName, options.targetFormat, "remove-bg"),
    width: outImageData.width,
    height: outImageData.height,
    diagnostics: pipelineResult.diagnostics,
    alphaMaskBuffer: alphaCopy.buffer,
    maskWidth: decoded.width,
    maskHeight: decoded.height,
  };

  postEvent({ type: "COMPLETE", jobId, result }, [outputBuffer, alphaCopy.buffer]);
}

self.onmessage = (event: MessageEvent<BgWorkerCommand>) => {
  const cmd = event.data;
  if (!cmd) return;

  if (cmd.type === "CANCEL") {
    cancelledJobs.add(cmd.jobId);
    return;
  }

  if (cmd.type === "PROCESS") {
    cancelledJobs.delete(cmd.jobId);
    processBgJob(cmd.jobId, cmd.payload)
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          postEvent({ type: "CANCELLED", jobId: cmd.jobId });
          return;
        }
        if (typeof err === "object" && err !== null && "code" in err && "message" in err) {
          const typed = err as { code: string; message: string; recoverable?: boolean };
          postEvent({
            type: "ERROR",
            jobId: cmd.jobId,
            code: typed.code as never,
            message: typed.message,
            recoverable: typed.recoverable ?? true,
          });
          return;
        }
        postEvent({
          type: "ERROR",
          jobId: cmd.jobId,
          code: "UNKNOWN_ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Unexpected background removal error.",
          recoverable: true,
        });
      })
      .finally(() => {
        cancelledJobs.delete(cmd.jobId);
      });
  }
};
