export type MediaKind = "image" | "video" | "audio";

export type ImageFormat = "png" | "jpeg" | "webp" | "avif" | "gif";
export type VideoFormat = "mp4" | "webm" | "mkv" | "mov";
export type AudioFormat = "mp3" | "opus" | "wav" | "flac" | "aac" | "ogg";
export type MediaFormat = ImageFormat | VideoFormat | AudioFormat;

export type WorkloadTier = "light" | "medium" | "heavy";

export type JobStatus =
  | "queued"
  | "validating"
  | "loading-engine"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type ProcessingStage =
  | "loading-engine"
  | "decoding"
  | "processing"
  | "encoding"
  | "packaging";

export type EngineErrorCode =
  | "UNSUPPORTED_FORMAT"
  | "INVALID_MAGIC_BYTES"
  | "CORRUPTED_MEDIA"
  | "FILE_TOO_LARGE"
  | "DIMENSIONS_TOO_LARGE"
  | "CODEC_UNAVAILABLE"
  | "WEBGPU_UNAVAILABLE"
  | "MEMORY_EXHAUSTED"
  | "CANCELLED"
  | "WORKER_CRASHED"
  | "UNKNOWN_ERROR";

export interface EngineError {
  code: EngineErrorCode;
  message: string;
  recoverable: boolean;
  suggestion?: string;
}

export interface ValidatedFileInfo {
  file: File;
  kind: MediaKind;
  detectedFormat: MediaFormat;
  detectedMime: string;
  sizeBytes: number;
  sanitizedName: string;
  width?: number;
  height?: number;
  durationSec?: number;
}

export interface MediaJobResult {
  blob: Blob;
  outputFormat: MediaFormat;
  outputName: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
}

export interface MediaJob<TOptions = unknown> {
  id: string;
  source: ValidatedFileInfo;
  workloadTier: WorkloadTier;
  options: TOptions;
  status: JobStatus;
  stage?: ProcessingStage;
  progress: number; // 0..100
  statusMessage?: string;
  previewUrl?: string;
  outputUrl?: string;
  result?: MediaJobResult;
  error?: EngineError;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
}

export type WorkerCommand<TPayload = unknown> =
  | { type: "INIT"; requestId: string }
  | { type: "PROCESS"; jobId: string; payload: TPayload }
  | { type: "CANCEL"; jobId: string }
  | { type: "DISPOSE" };

export type WorkerEvent<TResult = unknown> =
  | { type: "READY"; requestId: string }
  | { type: "STAGE"; jobId: string; stage: ProcessingStage; message?: string }
  | { type: "PROGRESS"; jobId: string; progress: number; message?: string }
  | { type: "COMPLETE"; jobId: string; result: TResult }
  | { type: "CANCELLED"; jobId: string }
  | {
      type: "ERROR";
      jobId: string;
      code: EngineErrorCode;
      message: string;
      recoverable: boolean;
    };

export interface CapabilityProfile {
  webAssembly: boolean;
  webWorkers: boolean;
  offscreenCanvas: boolean;
  webGpu: boolean;
  webGl2: boolean;
  webCodecsVideo: boolean;
  webCodecsAudio: boolean;
  sharedArrayBuffer: boolean;
  crossOriginIsolated: boolean;
  hardwareConcurrency: number;
  deviceMemoryGb: number | null;
}
