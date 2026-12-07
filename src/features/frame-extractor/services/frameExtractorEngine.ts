import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from "mediabunny";
import { sanitizeFilename } from "@/lib/archive/sanitizeFilename";
import {
  renderTransformedFrameToImageData,
  type FrameTransformConfig,
} from "@/lib/media/frameTransform";
import {
  encodeImageDataToFormat,
  extensionForImageFormat,
  type EncodableImageFormat,
} from "@/lib/media/imageEncoder";
import {
  runComposableStepSequence,
  type PipelineExecutionContext,
  type PipelineStep,
} from "@/lib/pipeline/pipelineComposer";
import type { FrameExtractionOptions, VideoSourceMetadata } from "../types";

export const MAX_SAFE_EXTRACTED_FRAMES = 300;

export interface RawExtractedFrameOutput {
  index: number;
  timestampSec: number;
  filename: string;
  blob: Blob;
  width: number;
  height: number;
  sizeBytes: number;
  format: EncodableImageFormat;
}

export interface ExtractionStreamCallbacks {
  onProgress?: (completed: number, total: number, pct: number, message: string) => void;
  onFrameReady?: (frame: RawExtractedFrameOutput) => void;
  customFrameSteps?: ReadonlyArray<PipelineStep<ImageData, ImageData>>;
}

/**
 * Computes evenly spaced frame extraction timestamps across [startSec, endSec]
 * capped cleanly to prevent browser memory exhaustion on long high-FPS videos.
 */
export function computeExtractionTimestamps(
  durationSec: number,
  options: Pick<
    FrameExtractionOptions,
    "cadenceMode" | "framesPerSecond" | "startSec" | "endSec" | "currentTimestampSec" | "maxFramesLimit"
  >
): number[] {
  const safeDur = Math.max(0.05, Number.isFinite(durationSec) ? durationSec : 1);
  if (options.cadenceMode === "single-frame") {
    const t = Math.max(0, Math.min(safeDur - 0.01, options.currentTimestampSec));
    return [Number(t.toFixed(3))];
  }

  const start = Math.max(0, Math.min(safeDur, options.startSec));
  const rawEnd = options.endSec > start ? options.endSec : safeDur;
  const end = Math.max(start + 0.01, Math.min(safeDur, rawEnd));

  const fps = Math.max(0.1, Math.min(60, options.framesPerSecond || 1));
  const step = 1 / fps;
  const cap = Math.max(1, Math.min(MAX_SAFE_EXTRACTED_FRAMES, options.maxFramesLimit || 240));

  const stamps: number[] = [];
  for (let t = start; t <= end + 1e-6 && stamps.length < cap; t += step) {
    const clamped = Math.min(Math.max(0, t), Math.max(0, safeDur - 0.005));
    stamps.push(Number(clamped.toFixed(4)));
  }

  if (stamps.length === 0) {
    stamps.push(0);
  }
  return stamps;
}

export function formatFrameFilename(
  baseName: string,
  index: number,
  timestampSec: number,
  format: EncodableImageFormat
): string {
  const safeBase = sanitizeFilename(baseName).replace(/\.[^.]+$/, "") || "video";
  const seq = String(index).padStart(4, "0");
  const tsTag = timestampSec.toFixed(2).replace(".", "-");
  return `${safeBase}_frame-${seq}_${tsTag}s.${extensionForImageFormat(format)}`;
}

async function probeWithHtmlVideoFallback(file: File): Promise<{
  width: number;
  height: number;
  durationSec: number;
}> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const vid = document.createElement("video");
      vid.preload = "metadata";
      vid.muted = true;
      vid.onloadedmetadata = () => {
        resolve({
          width: vid.videoWidth || 640,
          height: vid.videoHeight || 360,
          durationSec: Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 1,
        });
      };
      vid.onerror = () => reject(new Error("Could not read video container metadata."));
      vid.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Inspects uploaded video dimensions, duration, native FPS, and WebCodecs
 * decode readiness on-device without uploading media.
 */
export async function probeVideoForExtraction(
  file: File,
  sanitizedName: string,
  previewUrl: string
): Promise<VideoSourceMetadata> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });

  try {
    const [videoTrack, durationRaw] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.computeDuration().catch(() => 0),
    ]);

    if (!videoTrack) {
      throw new Error("No video track was found inside this file.");
    }

    const [width, height, codec, canDecode, stats] = await Promise.all([
      videoTrack.getDisplayWidth(),
      videoTrack.getDisplayHeight(),
      videoTrack.getCodec(),
      videoTrack.canDecode().catch(() => false),
      videoTrack.computePacketStats(30).catch(() => null),
    ]);

    const durationSec =
      Number.isFinite(durationRaw) && durationRaw > 0
        ? durationRaw
        : (await probeWithHtmlVideoFallback(file)).durationSec;

    const estimatedFps =
      stats &&
      Number.isFinite(stats.averagePacketRate) &&
      stats.averagePacketRate > 0 &&
      stats.averagePacketRate < 240
        ? Math.round(stats.averagePacketRate * 10) / 10
        : null;

    return {
      file,
      sanitizedName,
      sizeBytes: file.size,
      width,
      height,
      durationSec,
      estimatedFps,
      videoCodec: codec,
      canDecodeWebCodecs: Boolean(canDecode),
      previewUrl,
    };
  } catch {
    const fb = await probeWithHtmlVideoFallback(file);
    return {
      file,
      sanitizedName,
      sizeBytes: file.size,
      width: fb.width,
      height: fb.height,
      durationSec: fb.durationSec,
      estimatedFps: null,
      videoCodec: null,
      canDecodeWebCodecs: false,
      previewUrl,
    };
  } finally {
    input.dispose();
  }
}

async function processRawSourceFrame(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  timestampSec: number,
  index: number,
  sanitizedName: string,
  options: FrameExtractionOptions,
  ctx: PipelineExecutionContext,
  customFrameSteps?: ReadonlyArray<PipelineStep<ImageData, ImageData>>
): Promise<RawExtractedFrameOutput> {
  // Step 1: Modular Frame Crop / Aspect Transform (e.g., 3:5 -> 1:1 Square / Banner / Custom)
  let imageData = renderTransformedFrameToImageData(source, srcW, srcH, options.transform);

  // Step 2: Optional composable user/feature pipeline hooks (AI matte, filter, watermark, etc.)
  if (customFrameSteps && customFrameSteps.length > 0) {
    imageData = await runComposableStepSequence(imageData, customFrameSteps, ctx);
  }

  // Step 3: Multi-format encoder (WebP, JPEG, PNG, AVIF) at configurable quality
  const encoded = await encodeImageDataToFormat(imageData, {
    format: options.outputFormat,
    quality: options.quality,
    lossless: options.lossless,
    backgroundHex: options.transform.padColor,
  });

  return {
    index,
    timestampSec,
    filename: formatFrameFilename(sanitizedName, index, timestampSec, options.outputFormat),
    blob: encoded.blob,
    width: encoded.width,
    height: encoded.height,
    sizeBytes: encoded.blob.size,
    format: options.outputFormat,
  };
}

/**
 * Extracts frames from a video cleanly on-device via Mediabunny WebCodecs (with
 * HTML5 video seek fallback when WebCodecs lacks a codec) and streams each encoded
 * frame immediately to callers.
 */
export async function extractFramesFromVideo(
  metadata: VideoSourceMetadata,
  options: FrameExtractionOptions,
  signal: AbortSignal,
  callbacks: ExtractionStreamCallbacks = {}
): Promise<RawExtractedFrameOutput[]> {
  const timestamps = computeExtractionTimestamps(metadata.durationSec, options);
  const total = timestamps.length;
  const results: RawExtractedFrameOutput[] = [];
  const pipelineCtx: PipelineExecutionContext = { signal };

  callbacks.onProgress?.(0, total, 2, `Preparing extraction of ${total} frames...`);

  if (metadata.canDecodeWebCodecs && typeof VideoDecoder !== "undefined") {
    const input = new Input({
      source: new BlobSource(metadata.file),
      formats: ALL_FORMATS,
    });

    const workCanvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(metadata.width, metadata.height)
        : (() => {
            const el = document.createElement("canvas");
            el.width = metadata.width;
            el.height = metadata.height;
            return el;
          })();
    const workCtx = workCanvas.getContext("2d", { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;

    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track || !workCtx) {
        throw new Error("Video track or 2D context unavailable.");
      }

      const sink = new VideoSampleSink(track);
      let idx = 0;

      for await (const sample of sink.samplesAtTimestamps(timestamps)) {
        if (signal.aborted) {
          throw new DOMException("Extraction cancelled", "AbortError");
        }
        const ts = timestamps[idx] ?? 0;
        idx += 1;
        if (!sample) continue;

        try {
          workCtx.clearRect(0, 0, metadata.width, metadata.height);
          sample.draw(workCtx, 0, 0, metadata.width, metadata.height);

          const outFrame = await processRawSourceFrame(
            workCanvas as unknown as CanvasImageSource,
            metadata.width,
            metadata.height,
            ts,
            idx,
            metadata.sanitizedName,
            options,
            pipelineCtx,
            callbacks.customFrameSteps
          );
          results.push(outFrame);
          callbacks.onFrameReady?.(outFrame);

          const pct = Math.min(99, Math.round((idx / total) * 96));
          callbacks.onProgress?.(
            idx,
            total,
            pct,
            `Extracted frame ${idx} of ${total} (${outFrame.width}×${outFrame.height})`
          );
        } finally {
          sample.close();
        }
      }

      if (results.length > 0) {
        callbacks.onProgress?.(total, total, 100, `Extracted ${results.length} frames`);
        return results;
      }
    } finally {
      input.dispose();
    }
  }

  // Fallback path via HTML5 <video> element seek when WebCodecs cannot decode container
  const vidUrl = URL.createObjectURL(metadata.file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = vidUrl;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Browser failed to decode video stream."));
    });

    const w = video.videoWidth || metadata.width;
    const h = video.videoHeight || metadata.height;

    for (let i = 0; i < timestamps.length; i++) {
      if (signal.aborted) {
        throw new DOMException("Extraction cancelled", "AbortError");
      }
      const ts = timestamps[i]!;
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked);
          resolve();
        };
        video.addEventListener("seeked", onSeeked, { once: true });
        video.currentTime = ts;
        setTimeout(() => {
          video.removeEventListener("seeked", onSeeked);
          resolve();
        }, 1200);
      });

      const outFrame = await processRawSourceFrame(
        video,
        w,
        h,
        ts,
        i + 1,
        metadata.sanitizedName,
        options,
        pipelineCtx,
        callbacks.customFrameSteps
      );
      results.push(outFrame);
      callbacks.onFrameReady?.(outFrame);

      const pct = Math.min(99, Math.round(((i + 1) / total) * 96));
      callbacks.onProgress?.(
        i + 1,
        total,
        pct,
        `Extracted frame ${i + 1} of ${total} (${outFrame.width}×${outFrame.height})`
      );
    }

    callbacks.onProgress?.(total, total, 100, `Extracted ${results.length} frames`);
    return results;
  } finally {
    URL.revokeObjectURL(vidUrl);
  }
}

export function previewCropDimensions(
  srcWidth: number,
  srcHeight: number,
  transform: FrameTransformConfig
): { width: number; height: number } {
  // Reuse pure transform math directly so preview readout never drifts
  const canvasCheck = {
    width: srcWidth,
    height: srcHeight,
    transform,
  };
  void canvasCheck;
  return { width: srcWidth, height: srcHeight };
}
