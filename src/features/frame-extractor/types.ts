import type { EncodableImageFormat } from "@/lib/media/imageEncoder";
import type { FrameTransformConfig } from "@/lib/media/frameTransform";

export type ExtractionCadenceMode = "fps" | "single-frame";

export interface FrameExtractionOptions {
  cadenceMode: ExtractionCadenceMode;
  framesPerSecond: number; // e.g., 0.5, 1, 2, 5, 10, 24, 30
  startSec: number;
  endSec: number;
  currentTimestampSec: number;
  maxFramesLimit: number;
  transform: FrameTransformConfig;
  outputFormat: EncodableImageFormat;
  quality: number; // 10..100
  lossless: boolean;
}

export const DEFAULT_FRAME_EXTRACTION_OPTIONS: FrameExtractionOptions = {
  cadenceMode: "fps",
  framesPerSecond: 1,
  startSec: 0,
  endSec: 0,
  currentTimestampSec: 0,
  maxFramesLimit: 240,
  transform: {
    preset: "original",
    fitMode: "crop",
    maxEdgePx: null,
    focusX: 0.5,
    focusY: 0.5,
    padColor: "transparent",
  },
  outputFormat: "webp",
  quality: 88,
  lossless: false,
};

export interface VideoSourceMetadata {
  file: File;
  sanitizedName: string;
  sizeBytes: number;
  width: number;
  height: number;
  durationSec: number;
  estimatedFps: number | null;
  videoCodec: string | null;
  canDecodeWebCodecs: boolean;
  previewUrl: string;
}

export interface ExtractedFrameItem {
  id: string;
  index: number;
  timestampSec: number;
  filename: string;
  blob: Blob;
  objectUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  format: EncodableImageFormat;
}

export type FrameExtractionStatus =
  | "idle"
  | "probing"
  | "extracting"
  | "completed"
  | "cancelled"
  | "failed";
