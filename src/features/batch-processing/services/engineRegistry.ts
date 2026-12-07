import { AudioProcessingEngine } from "@/features/audio/services/audioEngine";
import { DEFAULT_AUDIO_OPTIONS } from "@/features/audio/types";
import type { BatchProfileConfig } from "@/features/batch-processing/types";
import { ImageProcessingEngine } from "@/features/images/services/imageEngine";
import { DEFAULT_IMAGE_OPTIONS } from "@/features/images/types";
import { VideoProcessingEngine } from "@/features/videos/services/videoEngine";
import {
  DEFAULT_VIDEO_OPTIONS,
  type VideoEligibilityReport,
} from "@/features/videos/types";
import type {
  ImageFormat,
  MediaJobResult,
  MediaKind,
  ProcessingStage,
  ValidatedFileInfo,
} from "@/types/media";

export interface BatchEngineCallbacks {
  onStage?: (stage: ProcessingStage, message?: string) => void;
  onProgress?: (progress: number, message?: string) => void;
}

/**
 * Coordinates domain engines lazily across image, audio, and video jobs
 * without duplicating codec pipelines or exceeding bounded concurrency limits.
 */
export class BatchEngineRegistry {
  private readonly hardwareConcurrency: number;
  private imageEngine: ImageProcessingEngine | null = null;
  private audioEngine: AudioProcessingEngine | null = null;
  private videoEngine: VideoProcessingEngine | null = null;

  constructor(hardwareConcurrency = 4) {
    this.hardwareConcurrency = hardwareConcurrency;
  }

  private getImageEngine(): ImageProcessingEngine {
    if (!this.imageEngine) {
      this.imageEngine = new ImageProcessingEngine(this.hardwareConcurrency);
    }
    return this.imageEngine;
  }

  private getAudioEngine(): AudioProcessingEngine {
    if (!this.audioEngine) {
      this.audioEngine = new AudioProcessingEngine();
    }
    return this.audioEngine;
  }

  private getVideoEngine(): VideoProcessingEngine {
    if (!this.videoEngine) {
      this.videoEngine = new VideoProcessingEngine();
    }
    return this.videoEngine;
  }

  async runJob(
    jobId: string,
    source: ValidatedFileInfo,
    profile: BatchProfileConfig,
    preferWebGpu: boolean,
    videoEligibility: VideoEligibilityReport | undefined,
    callbacks: BatchEngineCallbacks = {}
  ): Promise<MediaJobResult> {
    if (source.kind === "image") {
      const res = await this.getImageEngine().enqueueJob(
        jobId,
        {
          file: source.file,
          sourceFormat: source.detectedFormat as ImageFormat,
          sanitizedName: source.sanitizedName,
          preferWebGpu,
          options: {
            ...DEFAULT_IMAGE_OPTIONS,
            ...profile.image,
            mode: "convert",
          },
        },
        callbacks
      );
      const blob = new Blob([res.buffer], { type: res.outputMime });
      return {
        blob,
        outputFormat: res.outputFormat,
        outputName: res.outputName,
        sizeBytes: blob.size,
        width: res.width,
        height: res.height,
      };
    }

    if (source.kind === "audio") {
      const res = await this.getAudioEngine().enqueueJob(
        jobId,
        {
          file: source.file,
          sanitizedName: source.sanitizedName,
          durationSec: source.durationSec,
          options: {
            ...DEFAULT_AUDIO_OPTIONS,
            ...profile.audio,
            trimEnabled: false,
          },
        },
        callbacks
      );
      return {
        blob: res.blob,
        outputFormat: res.outputFormat,
        outputName: res.outputName,
        sizeBytes: res.blob.size,
        durationSec: res.durationSec,
      };
    }

    const res = await this.getVideoEngine().enqueueJob(
      jobId,
      {
        file: source.file,
        sanitizedName: source.sanitizedName,
        eligibility: videoEligibility,
        options: {
          ...DEFAULT_VIDEO_OPTIONS,
          ...profile.video,
          mode: "convert",
        },
      },
      callbacks
    );

    return {
      blob: res.blob,
      outputFormat: res.outputFormat,
      outputName: res.outputName,
      sizeBytes: res.blob.size,
      width: res.width,
      height: res.height,
      durationSec: res.durationSec,
    };
  }

  cancelJob(jobId: string, kind?: MediaKind): void {
    if (!kind || kind === "image") this.imageEngine?.cancelJob(jobId);
    if (!kind || kind === "audio") this.audioEngine?.cancelJob(jobId);
    if (!kind || kind === "video") this.videoEngine?.cancelJob(jobId);
  }

  cancelAll(): void {
    this.imageEngine?.cancelAll();
    this.audioEngine?.cancelAll();
    this.videoEngine?.cancelAll();
  }

  dispose(): void {
    this.imageEngine?.dispose();
    this.audioEngine?.dispose();
    this.videoEngine?.dispose();
    this.imageEngine = null;
    this.audioEngine = null;
    this.videoEngine = null;
  }
}
