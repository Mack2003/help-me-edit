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
} from "mediabunny";
import { PROGRESS_MIN_DELTA, PROGRESS_THROTTLE_MS } from "@/config/limits";
import {
  buildVideoOutputFilename,
  mimeForVideoTarget,
  resolveVideoDimensions,
} from "@/features/videos/services/videoGeometry";
import type {
  VideoBgWorkerPayload,
  VideoBgWorkerResult,
} from "@/features/videos/background-removal/workers/videoBg.worker";
import { analyzeVideoScene } from "@/features/videos/background-removal/engine/videoAnalyzer";
import { reconstructBackgroundRemovedVideo } from "@/features/videos/background-removal/engine/videoReconstructionEngine";
import type { VideoSceneAnalysis } from "@/features/videos/background-removal/types/videoBg";
import type {
  VideoProcessPayload,
  VideoProcessResult,
  VideoQualityPreset,
  VideoTargetFormat,
} from "@/features/videos/types";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";
import { BoundedQueueScheduler } from "@/lib/workers/boundedQueue";
import { TypedWorkerClient } from "@/lib/workers/workerClient";
import type { EngineError, ProcessingStage } from "@/types/media";
import type { FFmpeg } from "@ffmpeg/ffmpeg";

export interface VideoEngineCallbacks {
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

/**
 * Primary hardware-accelerated WebCodecs + Mediabunny video engine with dedicated worker
 * multi-stage background removal (AI keyframe segmentation + tracking + foreground-protected
 * chroma key + guided matte refinement + VP9 alpha export) and controlled FFmpeg.wasm fallback.
 */
export class VideoProcessingEngine {
  private readonly scheduler = new BoundedQueueScheduler(1);
  private bgWorkerClient: TypedWorkerClient<VideoBgWorkerPayload, VideoBgWorkerResult> | null =
    null;
  private ffmpeg: FFmpeg | null = null;
  private ffmpegLoadPromise: Promise<FFmpeg> | null = null;

  private getBgWorkerClient():
    | TypedWorkerClient<VideoBgWorkerPayload, VideoBgWorkerResult>
    | null {
    if (typeof Worker === "undefined") return null;
    if (!this.bgWorkerClient) {
      this.bgWorkerClient = new TypedWorkerClient(
        () =>
          new Worker(
            new URL("../background-removal/workers/videoBg.worker.ts", import.meta.url),
            { type: "module" }
          )
      );
    }
    return this.bgWorkerClient;
  }

  async analyzeScene(file: File, signal?: AbortSignal): Promise<VideoSceneAnalysis> {
    const capabilities = await probeCapabilities();
    const client = this.getBgWorkerClient();
    if (client && typeof OffscreenCanvas !== "undefined") {
      try {
        const res = await client.runJob({
          jobId: `analyze-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          payload: { task: "analyze", file, preferWebGpu: capabilities.webGpu },
          signal,
        });
        if (res.task === "analyze") {
          return {
            width: res.width,
            height: res.height,
            durationSec: res.durationSec,
            fps: res.fps,
            sampledFrameCount: res.sampledFrameCount,
            motionScore: res.motionScore,
            background: res.background,
            foreground: {
              objectCount: res.candidates.length,
              candidates: res.candidates,
              selectedObjectIds: res.selectedObjectIds,
              confidence: res.confidence,
              previewMask: new Float32Array(res.previewMaskBuffer),
              previewWidth: res.previewWidth,
              previewHeight: res.previewHeight,
            },
            previewRgba: new Uint8ClampedArray(res.previewRgbaBuffer),
            limitations: res.limitations,
          };
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        // Fall through to in-page analyzer if worker lacks OffscreenCanvas/VideoSampleSink
      }
    }
    return analyzeVideoScene(file, capabilities.webGpu);
  }

  enqueueJob(
    jobId: string,
    payload: VideoProcessPayload,
    callbacks: VideoEngineCallbacks = {}
  ): Promise<VideoProcessResult> {
    return this.scheduler.enqueue({
      id: jobId,
      run: (signal) => this.executeJob(jobId, payload, callbacks, signal),
    });
  }

  private async executeJob(
    jobId: string,
    payload: VideoProcessPayload,
    callbacks: VideoEngineCallbacks,
    signal: AbortSignal
  ): Promise<VideoProcessResult> {
    if (signal.aborted) {
      throw new DOMException("Job cancelled", "AbortError");
    }

    const capabilities = await probeCapabilities();
    const { options } = payload;

    // Background removal uses dedicated foreground-first multi-stage worker pipeline
    if (options.mode === "remove-bg") {
      if (!capabilities.webCodecsVideo) {
        throw {
          code: "CODEC_UNAVAILABLE",
          message: "Video background removal requires browser WebCodecs support.",
          recoverable: false,
          suggestion: "Switch to Chrome, Edge, Firefox 130+, or Safari 16.4+.",
        } satisfies EngineError;
      }

      const client = this.getBgWorkerClient();
      if (client && typeof OffscreenCanvas !== "undefined") {
        try {
          const workerRes = await client.runJob({
            jobId,
            payload: {
              task: "process",
              payload: {
                ...payload,
                preferWebGpu: capabilities.webGpu,
              },
            },
            signal,
            onStage: callbacks.onStage,
            onProgress: callbacks.onProgress,
          });
          if (workerRes.task === "process") {
            const blob = new Blob([workerRes.buffer], { type: workerRes.outputMime });
            return {
              blob,
              outputFormat: workerRes.outputFormat as VideoTargetFormat,
              outputName: workerRes.outputName,
              width: workerRes.width,
              height: workerRes.height,
              durationSec: workerRes.durationSec,
              usedFallbackEngine: workerRes.usedFallbackEngine,
            };
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            throw err;
          }
          // Fall back gracefully to main-thread reconstruction only if worker codecs failed
          if (
            typeof err === "object" &&
            err !== null &&
            "code" in err &&
            err.code === "WORKER_CRASHED"
          ) {
            return reconstructBackgroundRemovedVideo(
              { ...payload, preferWebGpu: capabilities.webGpu },
              callbacks,
              signal
            );
          }
          throw err;
        }
      }

      return reconstructBackgroundRemovedVideo(
        { ...payload, preferWebGpu: capabilities.webGpu },
        callbacks,
        signal
      );
    }

    if (capabilities.webCodecsVideo && payload.eligibility?.canDecodeVideo !== false) {
      try {
        return await this.runMediabunnyPipeline(payload, callbacks, signal);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw err;
        }
        // If Mediabunny rejects due to browser codec limits (e.g., Firefox AAC audio encode), fall back to FFmpeg
        if (
          typeof err === "object" &&
          err !== null &&
          "code" in err &&
          err.code === "CODEC_UNAVAILABLE"
        ) {
          callbacks.onStage?.(
            "loading-engine",
            "Switching to FFmpeg.wasm compatibility fallback..."
          );
          return this.runFfmpegFallback(jobId, payload, callbacks, signal);
        }
        throw err;
      }
    }

    return this.runFfmpegFallback(jobId, payload, callbacks, signal);
  }

  private async runMediabunnyPipeline(
    payload: VideoProcessPayload,
    callbacks: VideoEngineCallbacks,
    signal: AbortSignal
  ): Promise<VideoProcessResult> {
    const { file, sanitizedName, eligibility, options } = payload;
    const effectiveFormat: VideoTargetFormat = options.targetFormat;

    const input = new Input({
      source: new BlobSource(file),
      formats: ALL_FORMATS,
    });

    const target = new BufferTarget();
    const output = new Output({
      format: createOutputFormat(effectiveFormat),
      target,
    });

    let conversion: Conversion | null = null;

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

      const resolvedDims = resolveVideoDimensions(origW, origH, options);
      const quality = mapQuality(options.qualityPreset);
      const needsVideoResize = resolvedDims.resized;

      callbacks.onStage?.("processing", "Initializing WebCodecs pipeline...");
      callbacks.onProgress?.(10, "Configuring encoders...");

      conversion = await Conversion.init({
        input,
        output,
        showWarnings: false,
        video: {
          ...(needsVideoResize
            ? { width: resolvedDims.width, height: resolvedDims.height, fit: "contain" }
            : {}),
          ...(options.fps !== "original" ? { frameRate: options.fps } : {}),
          quality,
        },
        audio:
          options.audioMode === "mute"
            ? { discard: true }
            : {
                // Preserve compatible audio or let Mediabunny transcode cleanly to container codec
              },
      });

      if (!conversion.isValid) {
        const reasons = conversion.discardedTracks
          .map((d) => `${d.track.type}: ${d.reason}`)
          .join(", ");
        throw {
          code: "CODEC_UNAVAILABLE",
          message: `WebCodecs cannot output ${effectiveFormat.toUpperCase()} (${reasons || "unsupported track configuration"}).`,
          recoverable: true,
          suggestion: "Fallback engine or a different container format will be tried.",
        } satisfies EngineError;
      }

      let lastProgressAt = 0;
      let lastProgressVal = -1;

      conversion.onProgress = (ratio: number) => {
        const pct = Math.max(12, Math.min(98, Math.round(12 + ratio * 86)));
        const now = Date.now();
        if (
          now - lastProgressAt >= PROGRESS_THROTTLE_MS ||
          pct - lastProgressVal >= PROGRESS_MIN_DELTA
        ) {
          lastProgressAt = now;
          lastProgressVal = pct;
          callbacks.onProgress?.(pct, `Transcoding ${effectiveFormat.toUpperCase()} (${pct}%)...`);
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

      const blob = new Blob([rawBuffer], { type: mimeForVideoTarget(effectiveFormat) });
      callbacks.onProgress?.(100, "Completed");

      return {
        blob,
        outputFormat: effectiveFormat,
        outputName: buildVideoOutputFilename(sanitizedName, effectiveFormat, options.mode),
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
      input.dispose();
    }
  }

  private async ensureFfmpegLoaded(signal: AbortSignal): Promise<FFmpeg> {
    if (this.ffmpeg && this.ffmpeg.loaded) return this.ffmpeg;
    if (this.ffmpegLoadPromise) return this.ffmpegLoadPromise;

    this.ffmpegLoadPromise = (async () => {
      const [{ FFmpeg: FFmpegClass }, { toBlobURL }] = await Promise.all([
        import("@ffmpeg/ffmpeg"),
        import("@ffmpeg/util"),
      ]);

      const instance = new FFmpegClass();
      const useMt =
        typeof window !== "undefined" &&
        Boolean(window.crossOriginIsolated) &&
        typeof SharedArrayBuffer !== "undefined";
      const baseDir = useMt ? "/ffmpeg/mt" : "/ffmpeg/st";
      const classWorkerURL = new URL("/ffmpeg/ffmpeg-worker.js", window.location.origin).href;

      try {
        await instance.load(
          {
            classWorkerURL,
            coreURL: await toBlobURL(`${baseDir}/ffmpeg-core.js`, "text/javascript"),
            wasmURL: await toBlobURL(`${baseDir}/ffmpeg-core.wasm`, "application/wasm"),
            ...(useMt
              ? {
                  workerURL: await toBlobURL(
                    `${baseDir}/ffmpeg-core.worker.js`,
                    "text/javascript"
                  ),
                }
              : {}),
          },
          { signal }
        );
      } catch (err) {
        if (useMt && !signal.aborted) {
          await instance.load(
            {
              classWorkerURL,
              coreURL: await toBlobURL("/ffmpeg/st/ffmpeg-core.js", "text/javascript"),
              wasmURL: await toBlobURL("/ffmpeg/st/ffmpeg-core.wasm", "application/wasm"),
            },
            { signal }
          );
        } else {
          throw err;
        }
      }

      this.ffmpeg = instance;
      return instance;
    })();

    try {
      return await this.ffmpegLoadPromise;
    } catch (err) {
      this.ffmpegLoadPromise = null;
      this.ffmpeg = null;
      throw err;
    }
  }

  private async runFfmpegFallback(
    jobId: string,
    payload: VideoProcessPayload,
    callbacks: VideoEngineCallbacks,
    signal: AbortSignal
  ): Promise<VideoProcessResult> {
    const { file, sanitizedName, eligibility, options } = payload;

    callbacks.onStage?.("loading-engine", "Loading FFmpeg.wasm fallback engine...");
    callbacks.onProgress?.(6, "Loading FFmpeg.wasm fallback...");

    const ffmpeg = await this.ensureFfmpegLoaded(signal);
    const { fetchFile } = await import("@ffmpeg/util");

    const safeTag = jobId.replace(/[^a-zA-Z0-9_-]/g, "");
    const inputExt = sanitizedName.includes(".") ? sanitizedName.split(".").pop() || "mp4" : "mp4";
    const fsInput = `vin_${safeTag}.${inputExt}`;
    const fsOutput = `vout_${safeTag}.${options.targetFormat}`;

    const resolvedDims = resolveVideoDimensions(
      eligibility?.width || 1280,
      eligibility?.height || 720,
      options
    );

    const handleAbort = () => {
      try {
        ffmpeg.terminate();
      } catch {
        // Ignore
      }
      this.ffmpeg = null;
      this.ffmpegLoadPromise = null;
    };

    let lastProgressAt = 0;
    let lastProgressVal = -1;
    const handleProgress = ({ progress }: { progress: number }) => {
      const pct = Math.max(12, Math.min(96, Math.round(12 + progress * 84)));
      const now = Date.now();
      if (
        now - lastProgressAt >= PROGRESS_THROTTLE_MS ||
        pct - lastProgressVal >= PROGRESS_MIN_DELTA
      ) {
        lastProgressAt = now;
        lastProgressVal = pct;
        callbacks.onProgress?.(pct, `FFmpeg transcoding (${pct}%)...`);
      }
    };

    signal.addEventListener("abort", handleAbort, { once: true });
    ffmpeg.on("progress", handleProgress);

    try {
      await ffmpeg.writeFile(fsInput, await fetchFile(file));

      const args: string[] = ["-y", "-i", fsInput];
      if (resolvedDims.resized) {
        args.push("-vf", `scale=${resolvedDims.width}:${resolvedDims.height}`);
      }
      if (options.fps !== "original") {
        args.push("-r", String(options.fps));
      }

      const crf =
        options.qualityPreset === "compact"
          ? "30"
          : options.qualityPreset === "high"
            ? "20"
            : options.qualityPreset === "very-high"
              ? "17"
              : "24";

      if (options.targetFormat === "webm") {
        args.push("-c:v", "libvpx", "-crf", crf, "-b:v", "1M");
        args.push(...(options.audioMode === "mute" ? ["-an"] : ["-c:a", "libopus"]));
      } else {
        args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", crf, "-pix_fmt", "yuv420p");
        args.push(...(options.audioMode === "mute" ? ["-an"] : ["-c:a", "aac"]));
        if (options.targetFormat === "mp4" || options.targetFormat === "mov") {
          args.push("-movflags", "+faststart");
        }
      }

      args.push(fsOutput);

      callbacks.onStage?.("processing", "Transcoding video in FFmpeg fallback...");
      const exitCode = await ffmpeg.exec(args, -1, { signal });
      if (exitCode !== 0) {
        throw {
          code: "CORRUPTED_MEDIA",
          message: `FFmpeg fallback failed with exit code ${exitCode}.`,
          recoverable: true,
        } satisfies EngineError;
      }

      const rawOut = await ffmpeg.readFile(fsOutput);
      const bytes =
        rawOut instanceof Uint8Array
          ? rawOut
          : new TextEncoder().encode(String(rawOut));
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);

      const blob = new Blob([copy.buffer], {
        type: mimeForVideoTarget(options.targetFormat),
      });

      callbacks.onProgress?.(100, "Completed");
      return {
        blob,
        outputFormat: options.targetFormat,
        outputName: buildVideoOutputFilename(
          sanitizedName,
          options.targetFormat,
          options.mode
        ),
        width: resolvedDims.width,
        height: resolvedDims.height,
        durationSec: eligibility?.durationSec,
        usedFallbackEngine: "ffmpeg-wasm",
      };
    } catch (err) {
      if (signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        throw new DOMException("Job cancelled", "AbortError");
      }
      throw err;
    } finally {
      signal.removeEventListener("abort", handleAbort);
      ffmpeg.off("progress", handleProgress);
      if (this.ffmpeg && this.ffmpeg.loaded) {
        await this.ffmpeg.deleteFile(fsInput).catch(() => {});
        await this.ffmpeg.deleteFile(fsOutput).catch(() => {});
      }
    }
  }

  cancelJob(jobId: string): void {
    this.scheduler.cancel(jobId);
  }

  cancelAll(): void {
    this.scheduler.cancelAll();
  }

  dispose(): void {
    this.cancelAll();
    this.bgWorkerClient?.dispose();
    this.bgWorkerClient = null;
    try {
      this.ffmpeg?.terminate();
    } catch {
      // Ignore
    }
    this.ffmpeg = null;
    this.ffmpegLoadPromise = null;
  }
}
