import { describe, expect, it } from "vitest";
import { DEFAULT_AUDIO_OPTIONS } from "@/features/audio/types";
import {
  buildAudioFfmpegArgs,
  buildAudioOutputFilename,
  validateTrimRange,
} from "./ffmpegArgs";

describe("validateTrimRange", () => {
  it("accepts valid start/end ranges within duration", () => {
    expect(validateTrimRange(0.5, 4.2, 10)).toEqual({ valid: true });
  });

  it("rejects negative start, inverted end, or out-of-bounds end", () => {
    expect(validateTrimRange(-1, 2, 10).valid).toBe(false);
    expect(validateTrimRange(5, 3, 10).valid).toBe(false);
    expect(validateTrimRange(2, 12, 10).valid).toBe(false);
  });
});

describe("buildAudioFfmpegArgs", () => {
  it("builds MP3 arguments with trim, bitrate, sample rate, and mono channel", () => {
    const args = buildAudioFfmpegArgs("in.wav", "out.mp3", {
      ...DEFAULT_AUDIO_OPTIONS,
      targetFormat: "mp3",
      bitrateKbps: 192,
      sampleRate: 44100,
      channels: "mono",
      trimEnabled: true,
      trimStartSec: 1.5,
      trimEndSec: 5.0,
    });

    expect(args).toEqual([
      "-y",
      "-i",
      "in.wav",
      "-vn",
      "-ss",
      "1.500",
      "-to",
      "5.000",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "192k",
      "-ar",
      "44100",
      "-ac",
      "1",
      "out.mp3",
    ]);
  });

  it("maps unsupported 44100 Hz to 48000 Hz when encoding libopus", () => {
    const args = buildAudioFfmpegArgs("in.mp3", "out.opus", {
      ...DEFAULT_AUDIO_OPTIONS,
      targetFormat: "opus",
      sampleRate: 44100,
    });
    expect(args).toContain("libopus");
    expect(args).toContain("48000");
  });

  it("omits bitrate flags for lossless FLAC and WAV", () => {
    const args = buildAudioFfmpegArgs("in.wav", "out.flac", {
      ...DEFAULT_AUDIO_OPTIONS,
      targetFormat: "flac",
    });
    expect(args).toContain("flac");
    expect(args).not.toContain("-b:a");
  });
});

describe("buildAudioOutputFilename", () => {
  it("uses .m4a for AAC and appends -trimmed when trimming is enabled", () => {
    expect(buildAudioOutputFilename("voice.wav", "aac", false)).toBe("voice.m4a");
    expect(buildAudioOutputFilename("voice.mp3", "opus", true)).toBe(
      "voice-trimmed.opus"
    );
  });
});
