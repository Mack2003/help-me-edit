import {
  DEFAULT_AUDIO_EDIT_CONFIG,
  type AudioEditPipelineConfig,
  type AudioFxPresetId,
} from "@/lib/audio/audioEffects";

export type AudioTargetFormat = "mp3" | "opus" | "wav" | "flac" | "aac" | "ogg";
export type AudioPreset = "balanced" | "compact" | "high-fidelity" | "lossless";
export type AudioChannelMode = "original" | "mono" | "stereo";
export type AudioSampleRate = "original" | 16000 | 24000 | 44100 | 48000;
export type AudioBatchOperationMode = "individual" | "concat" | "mix";

export interface AudioJobOptions {
  targetFormat: AudioTargetFormat;
  preset: AudioPreset;
  bitrateKbps: number; // 64..320 for lossy formats
  sampleRate: AudioSampleRate;
  channels: AudioChannelMode;
  trimEnabled: boolean;
  trimStartSec: number;
  trimEndSec?: number;
  fxPreset?: AudioFxPresetId;
  edit?: AudioEditPipelineConfig;
  batchMode?: AudioBatchOperationMode;
}

export const DEFAULT_AUDIO_OPTIONS: AudioJobOptions = {
  targetFormat: "opus",
  preset: "balanced",
  bitrateKbps: 128,
  sampleRate: "original",
  channels: "original",
  trimEnabled: false,
  trimStartSec: 0,
  trimEndSec: undefined,
  fxPreset: "custom",
  edit: { ...DEFAULT_AUDIO_EDIT_CONFIG },
  batchMode: "individual",
};

export interface AudioInspection {
  durationSec?: number;
  sampleRate?: number;
  channels?: number;
  peaks: number[];
}

export interface AudioProcessPayload {
  file: File;
  sanitizedName: string;
  durationSec?: number;
  inputSampleRate?: number;
  sourceTrackIndex?: number;
  copyCodec?: boolean;
  options: AudioJobOptions;
}

export interface AudioMergePayload {
  items: Array<{
    file: File;
    sanitizedName: string;
    durationSec?: number;
    sourceTrackIndex?: number;
  }>;
  mergeMode: "concat" | "mix";
  outputStem: string;
  options: AudioJobOptions;
}

export interface AudioProcessResult {
  blob: Blob;
  outputFormat: AudioTargetFormat;
  outputName: string;
  durationSec?: number;
}
