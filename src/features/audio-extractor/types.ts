import {
  DEFAULT_AUDIO_EDIT_CONFIG,
  type AudioEditPipelineConfig,
  type AudioFxPresetId,
} from "@/lib/audio/audioEffects";
import type {
  AudioChannelMode,
  AudioPreset,
  AudioSampleRate,
  AudioTargetFormat,
} from "@/features/audio/types";

export type ExtractedAudioFormatChoice = "original" | AudioTargetFormat;

export interface VideoAudioExtractionOptions {
  requestedFormat: ExtractedAudioFormatChoice;
  selectedTrackIndex: number;
  preset: AudioPreset;
  bitrateKbps: number;
  sampleRate: AudioSampleRate;
  channels: AudioChannelMode;
  trimEnabled: boolean;
  trimStartSec: number;
  trimEndSec?: number;
  fxPreset: AudioFxPresetId;
  edit: AudioEditPipelineConfig;
}

export const DEFAULT_VIDEO_AUDIO_EXTRACTION_OPTIONS: VideoAudioExtractionOptions = {
  requestedFormat: "mp3",
  selectedTrackIndex: 0,
  preset: "balanced",
  bitrateKbps: 192,
  sampleRate: "original",
  channels: "original",
  trimEnabled: false,
  trimStartSec: 0,
  trimEndSec: undefined,
  fxPreset: "custom",
  edit: { ...DEFAULT_AUDIO_EDIT_CONFIG },
};
