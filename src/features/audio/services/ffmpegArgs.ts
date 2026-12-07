import type { AudioJobOptions, AudioTargetFormat } from "@/features/audio/types";
import {
  buildAudioFilterChain,
  buildBatchMergeFilterComplex,
  buildCutOutFilterComplex,
  computeEditedDurationSec,
  DEFAULT_AUDIO_EDIT_CONFIG,
  hasActiveAudioEdits,
} from "@/lib/audio/audioEffects";

export interface TrimValidation {
  valid: boolean;
  reason?: string;
}

export function isLosslessAudioFormat(format: AudioTargetFormat): boolean {
  return format === "wav" || format === "flac";
}

export function mimeForAudioTarget(format: AudioTargetFormat): string {
  switch (format) {
    case "mp3":
      return "audio/mpeg";
    case "opus":
      return "audio/opus";
    case "wav":
      return "audio/wav";
    case "flac":
      return "audio/flac";
    case "aac":
      return "audio/mp4";
    case "ogg":
      return "audio/ogg";
  }
}

export function extensionForAudioTarget(format: AudioTargetFormat): string {
  return format === "aac" ? "m4a" : format;
}

export function buildAudioOutputFilename(
  sanitizedInputName: string,
  targetFormat: AudioTargetFormat,
  trimEnabled: boolean,
  hasEdits = false
): string {
  const dotIdx = sanitizedInputName.lastIndexOf(".");
  const stem = dotIdx > 0 ? sanitizedInputName.slice(0, dotIdx) : sanitizedInputName;
  const suffix = trimEnabled ? "-trimmed" : hasEdits ? "-edited" : "";
  return `${stem}${suffix}.${extensionForAudioTarget(targetFormat)}`;
}

export function validateTrimRange(
  startSec: number,
  endSec: number | undefined,
  durationSec?: number
): TrimValidation {
  if (!Number.isFinite(startSec) || startSec < 0) {
    return { valid: false, reason: "Trim start time must be 0 seconds or greater." };
  }
  if (endSec !== undefined) {
    if (!Number.isFinite(endSec) || endSec <= startSec) {
      return { valid: false, reason: "Trim end time must be greater than start time." };
    }
    if (typeof durationSec === "number" && durationSec > 0 && endSec > durationSec + 0.25) {
      return {
        valid: false,
        reason: `Trim end time (${endSec.toFixed(1)}s) exceeds audio duration (${durationSec.toFixed(1)}s).`,
      };
    }
  }
  if (typeof durationSec === "number" && durationSec > 0 && startSec >= durationSec) {
    return {
      valid: false,
      reason: `Trim start time (${startSec.toFixed(1)}s) must be less than audio duration (${durationSec.toFixed(1)}s).`,
    };
  }
  return { valid: true };
}

export function validateCutMiddleRange(
  cutStartSec: number,
  cutEndSec: number,
  trimEnabled: boolean,
  trimStartSec: number,
  trimEndSec: number | undefined,
  durationSec?: number
): TrimValidation {
  if (!Number.isFinite(cutStartSec) || !Number.isFinite(cutEndSec) || cutEndSec <= cutStartSec) {
    return { valid: false, reason: "Cut-out end time must be greater than cut-out start time." };
  }
  if (trimEnabled && cutStartSec < trimStartSec) {
    return { valid: false, reason: "Cut-out region cannot start before the active Trim start." };
  }
  if (trimEnabled && typeof trimEndSec === "number" && cutEndSec > trimEndSec) {
    return { valid: false, reason: "Cut-out region cannot extend past the active Trim end." };
  }
  if (typeof durationSec === "number" && durationSec > 0 && cutEndSec > durationSec + 0.25) {
    return {
      valid: false,
      reason: `Cut-out end (${cutEndSec.toFixed(1)}s) exceeds track duration (${durationSec.toFixed(1)}s).`,
    };
  }
  return { valid: true };
}

function appendAudioCodecArgs(args: string[], options: AudioJobOptions): void {
  switch (options.targetFormat) {
    case "mp3":
      args.push("-c:a", "libmp3lame", "-b:a", `${options.bitrateKbps}k`);
      break;
    case "opus":
      args.push("-c:a", "libopus", "-b:a", `${options.bitrateKbps}k`);
      break;
    case "wav":
      args.push("-c:a", "pcm_s16le");
      break;
    case "flac":
      args.push("-c:a", "flac");
      break;
    case "aac":
      args.push("-c:a", "aac", "-b:a", `${options.bitrateKbps}k`, "-movflags", "+faststart");
      break;
    case "ogg":
      args.push("-c:a", "libvorbis", "-b:a", `${options.bitrateKbps}k`);
      break;
  }

  if (options.sampleRate !== "original") {
    // libopus supports 8000, 12000, 16000, 24000, 48000 Hz; map 44100 -> 48000 cleanly
    const effectiveRate =
      options.targetFormat === "opus" && options.sampleRate === 44100
        ? 48000
        : options.sampleRate;
    args.push("-ar", String(effectiveRate));
  }

  if (options.channels === "mono") {
    args.push("-ac", "1");
  } else if (options.channels === "stereo") {
    args.push("-ac", "2");
  }
}

export interface BuildAudioFfmpegContext {
  sourceTrackIndex?: number;
  copyCodec?: boolean;
  durationSec?: number;
  inputSampleRate?: number;
}

/**
 * Builds deterministic FFmpeg CLI arguments for audio transcoding, video-to-audio extraction,
 * sample-rate/channel configuration, trimming, cut-out splicing, and DSP filter chains.
 */
export function buildAudioFfmpegArgs(
  inputName: string,
  outputName: string,
  options: AudioJobOptions,
  context: BuildAudioFfmpegContext = {}
): string[] {
  const edit = options.edit ?? DEFAULT_AUDIO_EDIT_CONFIG;
  const editsActive = hasActiveAudioEdits(edit);

  // Fast lossless bitstream copy when extracting untouched audio from a video container
  if (context.copyCodec && !options.trimEnabled && !editsActive) {
    const trackIdx = context.sourceTrackIndex ?? 0;
    return [
      "-y",
      "-i",
      inputName,
      "-vn",
      "-map",
      `0:a:${trackIdx}`,
      "-c:a",
      "copy",
      outputName,
    ];
  }

  const args: string[] = ["-y", "-i", inputName, "-vn"];

  const effectiveDuration = computeEditedDurationSec(
    context.durationSec,
    options.trimEnabled,
    options.trimStartSec,
    options.trimEndSec,
    edit
  );
  const filters = buildAudioFilterChain(edit, {
    effectiveDurationSec: effectiveDuration,
    inputSampleRate: context.inputSampleRate,
  });

  if (edit.cutMiddleEnabled && edit.cutMiddleEndSec > edit.cutMiddleStartSec) {
    const specifier =
      context.sourceTrackIndex !== undefined
        ? `0:a:${context.sourceTrackIndex}`
        : "0:a:0";
    const graph = buildCutOutFilterComplex({
      sourceTrackSpecifier: specifier,
      trimEnabled: options.trimEnabled,
      trimStartSec: options.trimStartSec,
      trimEndSec: options.trimEndSec,
      cutStartSec: edit.cutMiddleStartSec,
      cutEndSec: edit.cutMiddleEndSec,
      afterFilters: filters,
    });
    args.push(
      "-filter_complex_threads",
      "1",
      "-filter_complex",
      graph.filterComplex,
      "-map",
      graph.outputPad
    );
  } else {
    if (context.sourceTrackIndex !== undefined) {
      args.push("-map", `0:a:${context.sourceTrackIndex}`);
    }
    if (options.trimEnabled) {
      if (options.trimStartSec > 0) {
        args.push("-ss", options.trimStartSec.toFixed(3));
      }
      if (typeof options.trimEndSec === "number" && options.trimEndSec > options.trimStartSec) {
        args.push("-to", options.trimEndSec.toFixed(3));
      }
    }
    if (filters.length > 0) {
      args.push("-af", filters.join(","));
    }
  }

  appendAudioCodecArgs(args, options);
  args.push(outputName);
  return args;
}

/**
 * Builds deterministic multi-input FFmpeg arguments for sequential Joining (`concat`)
 * or simultaneous Mixing (`amix`) across 2+ audio or extracted video soundtracks.
 */
export function buildMergeAudioFfmpegArgs(
  inputNames: string[],
  outputName: string,
  mergeMode: "concat" | "mix",
  options: AudioJobOptions,
  combinedDurationSec?: number
): string[] {
  const args: string[] = ["-y"];
  for (const name of inputNames) {
    args.push("-i", name);
  }

  const edit = options.edit ?? DEFAULT_AUDIO_EDIT_CONFIG;
  const afterFilters = buildAudioFilterChain(edit, {
    effectiveDurationSec: combinedDurationSec,
  });
  const graph = buildBatchMergeFilterComplex(inputNames.length, mergeMode, afterFilters);

  args.push(
    "-vn",
    "-filter_complex_threads",
    "1",
    "-filter_complex",
    graph.filterComplex,
    "-map",
    graph.outputPad
  );
  appendAudioCodecArgs(args, options);
  args.push(outputName);
  return args;
}
