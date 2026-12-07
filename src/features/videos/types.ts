import {
  DEFAULT_VIDEO_BG_CONTROLS,
  type VideoBackgroundDetection,
  type VideoBgRemovalControls,
} from "@/features/videos/background-removal/types/videoBg";

export type VideoTargetFormat = "mp4" | "webm" | "mkv" | "mov";
export type VideoOperationMode = "convert" | "remove-bg";
export type VideoQualityPreset = "balanced" | "compact" | "high" | "very-high";
export type VideoResolutionPreset =
  | "original"
  | "1080p"
  | "720p"
  | "480p"
  | "360p"
  | "custom";
export type VideoFpsOption = "original" | 60 | 30 | 24 | 15;
export type VideoAudioMode = "preserve" | "mute";
export type VideoBgStyle = "solid" | "blur" | "transparent";

export type VideoEligibilityStatus = "eligible" | "warning" | "blocked";

export interface VideoEligibilityReport {
  status: VideoEligibilityStatus;
  canDecodeVideo: boolean;
  canDecodeAudio: boolean;
  width: number;
  height: number;
  durationSec: number;
  estimatedFps: number | null;
  hasAudio: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  gpuBackend: "webgpu" | "webgl2" | "cpu-only";
  webCodecsReady: boolean;
  reasons: string[];
  recommendations: string[];
  suggestedDownscale720p: boolean;
}

export interface VideoJobOptions {
  mode: VideoOperationMode;
  targetFormat: VideoTargetFormat;
  qualityPreset: VideoQualityPreset;
  resolutionPreset: VideoResolutionPreset;
  customWidth?: number;
  customHeight?: number;
  keepAspectRatio: boolean;
  preventUpscale: boolean;
  fps: VideoFpsOption;
  audioMode: VideoAudioMode;
  bgStyle: VideoBgStyle;
  bgColor: string;
  bgControls: VideoBgRemovalControls;
}

export const DEFAULT_VIDEO_OPTIONS: VideoJobOptions = {
  mode: "convert",
  targetFormat: "mp4",
  qualityPreset: "balanced",
  resolutionPreset: "original",
  keepAspectRatio: true,
  preventUpscale: true,
  fps: "original",
  audioMode: "preserve",
  bgStyle: "transparent",
  bgColor: "#0f172a",
  bgControls: { ...DEFAULT_VIDEO_BG_CONTROLS },
};

export interface VideoProcessPayload {
  file: File;
  sanitizedName: string;
  eligibility?: VideoEligibilityReport;
  detectedBg?: VideoBackgroundDetection;
  bgControls?: VideoBgRemovalControls;
  options: VideoJobOptions;
}

export interface VideoProcessResult {
  blob: Blob;
  outputFormat: VideoTargetFormat;
  outputName: string;
  width?: number;
  height?: number;
  durationSec?: number;
  usedFallbackEngine: "mediabunny-webcodecs" | "ffmpeg-wasm";
}
