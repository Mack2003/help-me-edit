import { PROGRESS_MIN_DELTA, PROGRESS_THROTTLE_MS } from "@/config/limits";
import {
  buildAudioFfmpegArgs,
  buildAudioOutputFilename,
  buildMergeAudioFfmpegArgs,
  extensionForAudioTarget,
  mimeForAudioTarget,
  validateCutMiddleRange,
  validateTrimRange,
} from "@/features/audio/services/ffmpegArgs";
import type {
  AudioMergePayload,
  AudioProcessPayload,
  AudioProcessResult,
} from "@/features/audio/types";
import { computeEditedDurationSec, DEFAULT_AUDIO_EDIT_CONFIG, hasActiveAudioEdits } from "@/lib/audio/audioEffects";
import { BoundedQueueScheduler } from "@/lib/workers/boundedQueue";
import type { EngineError, ProcessingStage } from "@/types/media";
import type { FFmpeg } from "@ffmpeg/ffmpeg";

export interface AudioEngineCallbacks {
  onStage?: (stage: ProcessingStage, message?: string) => void;
  onProgress?: (progress: number, message?: string) => void;
}

/**
 * Reusable FFmpeg.wasm audio engine backed by a single-concurrency bounded queue.
 * Self-hosts WASM assets from /ffmpeg/mt or /ffmpeg/st and supports hard termination on cancel.
 */
export class AudioProcessingEngine {
  private readonly scheduler = new BoundedQueueScheduler(1);
  private ffmpeg: FFmpeg | null = null;
  private loadPromise: Promise<FFmpeg> | null = null;

  private async ensureLoaded(
    callbacks: AudioEngineCallbacks,
    signal?: AbortSignal
  ): Promise<FFmpeg> {
    if (signal?.aborted) {
      throw new DOMException("Job cancelled", "AbortError");
    }

    if (this.ffmpeg && this.ffmpeg.loaded) {
      return this.ffmpeg;
    }

    if (this.loadPromise) {
      return this.loadPromise;
    }

    callbacks.onStage?.("loading-engine", "Loading local FFmpeg audio engine...");
    callbacks.onProgress?.(5, "Loading local FFmpeg audio engine...");

    this.loadPromise = (async () => {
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
        const coreURL = await toBlobURL(`${baseDir}/ffmpeg-core.js`, "text/javascript");
        const wasmURL = await toBlobURL(`${baseDir}/ffmpeg-core.wasm`, "application/wasm");
        const workerURL = useMt
          ? await toBlobURL(`${baseDir}/ffmpeg-core.worker.js`, "text/javascript")
          : undefined;

        await instance.load(
          {
            classWorkerURL,
            coreURL,
            wasmURL,
            ...(workerURL ? { workerURL } : {}),
          },
          { signal }
        );
      } catch (err) {
        // If multi-thread core fails on a browser edge case, retry single-thread fallback once
        if (useMt && !signal?.aborted) {
          const coreURL = await toBlobURL("/ffmpeg/st/ffmpeg-core.js", "text/javascript");
          const wasmURL = await toBlobURL("/ffmpeg/st/ffmpeg-core.wasm", "application/wasm");
          await instance.load(
            {
              classWorkerURL,
              coreURL,
              wasmURL,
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
      return await this.loadPromise;
    } catch (err) {
      this.loadPromise = null;
      this.ffmpeg = null;
      throw err;
    }
  }

  enqueueJob(
    jobId: string,
    payload: AudioProcessPayload,
    callbacks: AudioEngineCallbacks = {}
  ): Promise<AudioProcessResult> {
    return this.scheduler.enqueue({
      id: jobId,
      run: (signal) => this.executeJob(jobId, payload, callbacks, signal),
    });
  }

  enqueueMergeJob(
    jobId: string,
    payload: AudioMergePayload,
    callbacks: AudioEngineCallbacks = {}
  ): Promise<AudioProcessResult> {
    return this.scheduler.enqueue({
      id: jobId,
      run: (signal) => this.executeMergeJob(jobId, payload, callbacks, signal),
    });
  }

  private async executeJob(
    jobId: string,
    payload: AudioProcessPayload,
    callbacks: AudioEngineCallbacks,
    signal: AbortSignal
  ): Promise<AudioProcessResult> {
    const {
      file,
      sanitizedName,
      durationSec,
      inputSampleRate,
      sourceTrackIndex,
      copyCodec,
      options,
    } = payload;
    const edit = options.edit ?? DEFAULT_AUDIO_EDIT_CONFIG;

    if (options.trimEnabled) {
      const trimCheck = validateTrimRange(
        options.trimStartSec,
        options.trimEndSec,
        durationSec
      );
      if (!trimCheck.valid) {
        throw {
          code: "UNSUPPORTED_FORMAT",
          message: trimCheck.reason ?? "Invalid audio trim range.",
          recoverable: true,
          suggestion: "Adjust trim start/end timestamps within the clip duration.",
        } satisfies EngineError;
      }
    }

    if (edit.cutMiddleEnabled) {
      const cutCheck = validateCutMiddleRange(
        edit.cutMiddleStartSec,
        edit.cutMiddleEndSec,
        options.trimEnabled,
        options.trimStartSec,
        options.trimEndSec,
        durationSec
      );
      if (!cutCheck.valid) {
        throw {
          code: "UNSUPPORTED_FORMAT",
          message: cutCheck.reason ?? "Invalid cut-out range.",
          recoverable: true,
          suggestion: "Adjust the cut-out start/end region inside the track bounds.",
        } satisfies EngineError;
      }
    }

    const ffmpeg = await this.ensureLoaded(callbacks, signal);

    if (signal.aborted) {
      throw new DOMException("Job cancelled", "AbortError");
    }

    const [{ fetchFile }] = await Promise.all([import("@ffmpeg/util")]);

    const inputExt = sanitizedName.includes(".")
      ? sanitizedName.split(".").pop() || "bin"
      : "bin";
    const safeTag = jobId.replace(/[^a-zA-Z0-9_-]/g, "");
    const fsInput = `in_${safeTag}.${inputExt}`;
    const fsOutput = `out_${safeTag}.${extensionForAudioTarget(options.targetFormat)}`;
    const outputName = buildAudioOutputFilename(
      sanitizedName,
      options.targetFormat,
      options.trimEnabled,
      hasActiveAudioEdits(edit)
    );

    const logTail: string[] = [];
    let lastProgressAt = 0;
    let lastProgressVal = -1;

    const handleLog = ({ message }: { message: string }) => {
      if (message) {
        logTail.push(message);
        if (logTail.length > 15) logTail.shift();
      }
    };

    const handleProgress = ({ progress }: { progress: number }) => {
      const pct = Math.max(10, Math.min(95, Math.round(progress * 100)));
      const now = Date.now();
      if (now - lastProgressAt >= PROGRESS_THROTTLE_MS || pct - lastProgressVal >= PROGRESS_MIN_DELTA) {
        lastProgressAt = now;
        lastProgressVal = pct;
        callbacks.onProgress?.(pct, `Transcoding ${options.targetFormat.toUpperCase()}...`);
      }
    };

    const handleAbort = () => {
      // FFmpeg.wasm exec() cannot interrupt mid-call; terminate worker cleanly and reset singleton
      try {
        ffmpeg.terminate();
      } catch {
        // Ignore termination errors
      }
      this.ffmpeg = null;
      this.loadPromise = null;
    };

    signal.addEventListener("abort", handleAbort, { once: true });
    ffmpeg.on("log", handleLog);
    ffmpeg.on("progress", handleProgress);

    try {
      callbacks.onStage?.("decoding", "Staging audio into local worker...");
      callbacks.onProgress?.(10, "Staging audio...");

      const inputData = await fetchFile(file);
      if (signal.aborted) {
        throw new DOMException("Job cancelled", "AbortError");
      }

      await ffmpeg.writeFile(fsInput, inputData);

      callbacks.onStage?.("processing", `Converting to ${options.targetFormat.toUpperCase()}...`);
      callbacks.onProgress?.(15, `Converting to ${options.targetFormat.toUpperCase()}...`);

      const effectiveOptions =
        options.targetFormat === "opus" &&
        (options.sampleRate === 48000 ||
          (options.sampleRate === "original" && inputSampleRate === 48000))
          ? { ...options, sampleRate: 24000 as const }
          : options;

      const args = buildAudioFfmpegArgs(fsInput, fsOutput, effectiveOptions, {
        sourceTrackIndex,
        copyCodec,
        durationSec,
        inputSampleRate,
      });
      const usesFilterComplexWithOpus =
        effectiveOptions.targetFormat === "opus" && args.includes("-filter_complex");

      let exitCode: number;
      if (usesFilterComplexWithOpus) {
        const tmpWav = `stage_${safeTag}.wav`;
        const wavOpts = { ...effectiveOptions, targetFormat: "wav" as const };
        const stageArgs = buildAudioFfmpegArgs(fsInput, tmpWav, wavOpts, {
          sourceTrackIndex,
          copyCodec: false,
          durationSec,
          inputSampleRate,
        });
        exitCode = await ffmpeg.exec(stageArgs, -1, { signal });
        if (exitCode === 0 && !signal.aborted) {
          const encodeArgs = buildAudioFfmpegArgs(tmpWav, fsOutput, {
            ...effectiveOptions,
            sampleRate: 24000,
            trimEnabled: false,
            edit: { ...DEFAULT_AUDIO_EDIT_CONFIG },
          });
          exitCode = await ffmpeg.exec(encodeArgs, -1, { signal });
        }
        await this.ffmpeg?.deleteFile(tmpWav).catch(() => {});
      } else {
        exitCode = await ffmpeg.exec(args, -1, { signal });
      }

      if (signal.aborted) {
        throw new DOMException("Job cancelled", "AbortError");
      }

      if (exitCode !== 0) {
        const tail = logTail.slice(-3).join(" | ");
        throw {
          code: "CORRUPTED_MEDIA",
          message: `Audio conversion failed (FFmpeg exit ${exitCode}).`,
          recoverable: true,
          suggestion: tail
            ? `Detail: ${tail}`
            : "Try a different sample rate, bitrate, or target format.",
        } satisfies EngineError;
      }

      callbacks.onStage?.("packaging", "Packaging audio output...");
      callbacks.onProgress?.(98, "Finalizing audio file...");

      const rawOut = await ffmpeg.readFile(fsOutput);
      const bytes =
        rawOut instanceof Uint8Array
          ? rawOut
          : new TextEncoder().encode(String(rawOut));

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], {
        type: mimeForAudioTarget(options.targetFormat),
      });

      const baseEditedDur = computeEditedDurationSec(
        durationSec,
        options.trimEnabled,
        options.trimStartSec,
        options.trimEndSec,
        edit
      );
      const speedFactor = edit.speed && edit.speed > 0 ? edit.speed : 1;
      const outDuration =
        typeof baseEditedDur === "number" ? baseEditedDur / speedFactor : durationSec;

      callbacks.onProgress?.(100, "Completed");

      return {
        blob,
        outputFormat: options.targetFormat,
        outputName,
        durationSec: outDuration,
      };
    } catch (err) {
      if (signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        throw new DOMException("Job cancelled", "AbortError");
      }
      throw err;
    } finally {
      signal.removeEventListener("abort", handleAbort);
      ffmpeg.off("log", handleLog);
      ffmpeg.off("progress", handleProgress);

      // Clean MEMFS files immediately if instance is still alive
      if (this.ffmpeg && this.ffmpeg.loaded) {
        await this.ffmpeg.deleteFile(fsInput).catch(() => {});
        await this.ffmpeg.deleteFile(fsOutput).catch(() => {});
      }
    }
  }

  private async executeMergeJob(
    jobId: string,
    payload: AudioMergePayload,
    callbacks: AudioEngineCallbacks,
    signal: AbortSignal
  ): Promise<AudioProcessResult> {
    if (payload.items.length < 2) {
      throw {
        code: "UNSUPPORTED_FORMAT",
        message: "At least 2 audio tracks are required to join or mix.",
        recoverable: true,
        suggestion: "Add another track before running Join or Mix.",
      } satisfies EngineError;
    }

    const ffmpeg = await this.ensureLoaded(callbacks, signal);
    const [{ fetchFile }] = await Promise.all([import("@ffmpeg/util")]);

    const safeTag = jobId.replace(/[^a-zA-Z0-9_-]/g, "");
    const fsInputs: string[] = [];
    const ext = extensionForAudioTarget(payload.options.targetFormat);
    const fsOutput = `merged_${safeTag}.${ext}`;
    const suffix = payload.mergeMode === "concat" ? "-joined" : "-mixed";
    const outputName = `${payload.outputStem}${suffix}.${ext}`;

    const handleAbort = () => {
      try {
        ffmpeg.terminate();
      } catch {}
      this.ffmpeg = null;
      this.loadPromise = null;
    };

    const logTail: string[] = [];
    const handleLog = ({ message }: { message: string }) => {
      if (message) {
        logTail.push(message);
        if (logTail.length > 20) logTail.shift();
      }
    };

    const handleProgress = ({ progress }: { progress: number }) => {
      const pct = Math.max(15, Math.min(95, Math.round(progress * 100)));
      callbacks.onProgress?.(
        pct,
        payload.mergeMode === "concat" ? "Joining tracks..." : "Mixing tracks..."
      );
    };

    signal.addEventListener("abort", handleAbort, { once: true });
    ffmpeg.on("log", handleLog);
    ffmpeg.on("progress", handleProgress);

    try {
      callbacks.onStage?.("decoding", "Staging tracks into local worker...");
      callbacks.onProgress?.(10, "Staging tracks...");

      for (let i = 0; i < payload.items.length; i += 1) {
        const item = payload.items[i]!;
        const inExt = item.sanitizedName.includes(".")
          ? item.sanitizedName.split(".").pop() || "bin"
          : "bin";
        const fsName = `merge_${safeTag}_${i}.${inExt}`;
        fsInputs.push(fsName);
        const bytes = await fetchFile(item.file);
        if (signal.aborted) {
          throw new DOMException("Job cancelled", "AbortError");
        }
        await ffmpeg.writeFile(fsName, bytes);
      }

      const durations = payload.items
        .map((it) => it.durationSec ?? 0)
        .filter((d) => d > 0);
      const totalDur =
        durations.length === payload.items.length
          ? payload.mergeMode === "concat"
            ? durations.reduce((a, b) => a + b, 0)
            : Math.max(...durations)
          : undefined;

      callbacks.onStage?.(
        "processing",
        payload.mergeMode === "concat"
          ? "Joining clips cleanly..."
          : "Mixing tracks together..."
      );
      let exitCode: number;
      if (payload.options.targetFormat === "opus") {
        // Libopus in @ffmpeg/core-mt crashes on direct -filter_complex streams; stage losslessly via PCM WAV
        const tmpWav = `merge_stage_${safeTag}.wav`;
        const stageArgs = buildMergeAudioFfmpegArgs(
          fsInputs,
          tmpWav,
          payload.mergeMode,
          { ...payload.options, targetFormat: "wav" },
          totalDur
        );
        exitCode = await ffmpeg.exec(stageArgs, -1, { signal });
        if (exitCode === 0 && !signal.aborted) {
          const encodeArgs = buildAudioFfmpegArgs(tmpWav, fsOutput, {
            ...payload.options,
            sampleRate: 24000,
            trimEnabled: false,
            edit: { ...DEFAULT_AUDIO_EDIT_CONFIG },
          });
          exitCode = await ffmpeg.exec(encodeArgs, -1, { signal });
        }
        await this.ffmpeg?.deleteFile(tmpWav).catch(() => {});
      } else {
        const args = buildMergeAudioFfmpegArgs(
          fsInputs,
          fsOutput,
          payload.mergeMode,
          payload.options,
          totalDur
        );
        exitCode = await ffmpeg.exec(args, -1, { signal });
      }

      if (signal.aborted) {
        throw new DOMException("Job cancelled", "AbortError");
      }
      if (exitCode !== 0) {
        const tail = logTail.slice(-4).join(" | ");
        throw {
          code: "CORRUPTED_MEDIA",
          message: `Multi-track ${payload.mergeMode} failed (FFmpeg exit ${exitCode}): ${tail || "unknown"}`,
          recoverable: true,
          suggestion: tail || "Ensure all selected files contain valid audio streams.",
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
        type: mimeForAudioTarget(payload.options.targetFormat),
      });

      const speed = payload.options.edit?.speed || 1;
      callbacks.onProgress?.(100, "Completed");
      return {
        blob,
        outputFormat: payload.options.targetFormat,
        outputName,
        durationSec: typeof totalDur === "number" ? totalDur / speed : undefined,
      };
    } catch (err) {
      if (signal.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        throw new DOMException("Job cancelled", "AbortError");
      }
      if (typeof err === "object" && err !== null && "code" in err) {
        throw err;
      }
      const tail = logTail.slice(-4).join(" | ");
      throw {
        code: "CORRUPTED_MEDIA",
        message: `Audio ${payload.mergeMode} error: ${err instanceof Error ? err.message : String(err)}${tail ? ` (${tail})` : ""}`,
        recoverable: true,
        suggestion: tail || "Check audio inputs or try a different preset/format.",
      } satisfies EngineError;
    } finally {
      signal.removeEventListener("abort", handleAbort);
      ffmpeg.off("log", handleLog);
      ffmpeg.off("progress", handleProgress);
      if (this.ffmpeg && this.ffmpeg.loaded) {
        for (const f of fsInputs) {
          await this.ffmpeg.deleteFile(f).catch(() => {});
        }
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
    try {
      this.ffmpeg?.terminate();
    } catch {
      // Ignore
    }
    this.ffmpeg = null;
    this.loadPromise = null;
  }
}
