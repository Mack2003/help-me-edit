import { DEFAULT_AUDIO_OPTIONS, type AudioJobOptions } from "@/features/audio/types";
import { DEFAULT_IMAGE_OPTIONS, type ImageJobOptions } from "@/features/images/types";
import {
  DEFAULT_VIDEO_OPTIONS,
  type VideoEligibilityReport,
  type VideoJobOptions,
} from "@/features/videos/types";
import type { MediaJob } from "@/types/media";

export interface BatchProfileConfig {
  image: Pick<
    ImageJobOptions,
    "targetFormat" | "quality" | "lossless" | "resizeMode" | "percentage"
  >;
  audio: Pick<
    AudioJobOptions,
    "targetFormat" | "bitrateKbps" | "sampleRate" | "channels"
  >;
  video: Pick<
    VideoJobOptions,
    "targetFormat" | "qualityPreset" | "resolutionPreset" | "fps" | "audioMode"
  >;
}

export const DEFAULT_BATCH_PROFILE: BatchProfileConfig = {
  image: {
    targetFormat: DEFAULT_IMAGE_OPTIONS.targetFormat,
    quality: DEFAULT_IMAGE_OPTIONS.quality,
    lossless: DEFAULT_IMAGE_OPTIONS.lossless,
    resizeMode: "original",
    percentage: 100,
  },
  audio: {
    targetFormat: DEFAULT_AUDIO_OPTIONS.targetFormat,
    bitrateKbps: DEFAULT_AUDIO_OPTIONS.bitrateKbps,
    sampleRate: DEFAULT_AUDIO_OPTIONS.sampleRate,
    channels: DEFAULT_AUDIO_OPTIONS.channels,
  },
  video: {
    targetFormat: DEFAULT_VIDEO_OPTIONS.targetFormat,
    qualityPreset: DEFAULT_VIDEO_OPTIONS.qualityPreset,
    resolutionPreset: DEFAULT_VIDEO_OPTIONS.resolutionPreset,
    fps: DEFAULT_VIDEO_OPTIONS.fps,
    audioMode: DEFAULT_VIDEO_OPTIONS.audioMode,
  },
};

export type BatchStudioJob = MediaJob<BatchProfileConfig> & {
  videoEligibility?: VideoEligibilityReport;
};
