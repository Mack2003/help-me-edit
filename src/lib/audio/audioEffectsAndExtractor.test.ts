import { describe, expect, it } from "vitest";
import {
  buildAudioFfmpegArgs,
  buildMergeAudioFfmpegArgs,
} from "@/features/audio/services/ffmpegArgs";
import { DEFAULT_AUDIO_OPTIONS } from "@/features/audio/types";
import {
  AUDIO_EDIT_PRESETS,
  buildAtempoChain,
  buildAudioFilterChain,
  computeEditedDurationSec,
  createAudioFilterPipelineStep,
  DEFAULT_AUDIO_EDIT_CONFIG,
  hasActiveAudioEdits,
} from "./audioEffects";
import { assessAudioStreamCopy } from "./audioExtractor";

describe("Audio Effects Filtergraph & Presets", () => {
  it("keeps default config as a strict no-op filter chain", () => {
    expect(hasActiveAudioEdits(DEFAULT_AUDIO_EDIT_CONFIG)).toBe(false);
    expect(buildAudioFilterChain(DEFAULT_AUDIO_EDIT_CONFIG)).toEqual([]);
  });

  it("chains atempo filters cleanly outside [0.5, 2.0]", () => {
    expect(buildAtempoChain(1)).toEqual([]);
    expect(buildAtempoChain(0.25)).toEqual(["atempo=0.5", "atempo=0.5000"]);
    expect(buildAtempoChain(4.0)).toEqual(["atempo=2.0", "atempo=2.0000"]);
  });

  it("builds full ordered DSP chain including EQ, denoise, loudness, fades, and pitch shift", () => {
    const chain = buildAudioFilterChain(
      {
        ...DEFAULT_AUDIO_EDIT_CONFIG,
        highpassHz: 80,
        lowpassHz: 12000,
        denoiseMode: "light",
        bassDb: 3,
        midDb: -2,
        trebleDb: 1.5,
        compressorMode: "vocal",
        pitchSemitones: 5,
        speed: 1.25,
        preservePitch: true,
        fadeInSec: 0.5,
        fadeOutSec: 1.0,
        gainDb: 2.5,
        normalizeMode: "podcast-16",
        limiterEnabled: true,
      },
      { effectiveDurationSec: 10, inputSampleRate: 48000 }
    );

    expect(chain).toContain("highpass=f=80");
    expect(chain).toContain("lowpass=f=12000");
    expect(chain).toContain("afftdn=nr=10:nf=-25");
    expect(chain).toContain("bass=g=3.0:f=110:w=0.6");
    expect(chain).toContain("equalizer=f=1000:t=q:w=1.0:g=-2.0");
    expect(chain).toContain("treble=g=1.5:f=6000:w=0.6");
    expect(chain.some((f) => f.startsWith("acompressor="))).toBe(true);
    expect(chain.some((f) => f.startsWith("asetrate="))).toBe(true);
    expect(chain).toContain("aresample=48000");
    expect(chain).toContain("afade=t=in:st=0:d=0.50:curve=qsin");
    // 10s at 1.25x = 8.0s output -> fade out starts at 7.00s
    expect(chain).toContain("afade=t=out:st=7.00:d=1.00:curve=qsin");
    expect(chain).toContain("volume=2.5dB");
    expect(chain).toContain("loudnorm=I=-16:TP=-1.5:LRA=9");
    expect(chain).toContain("alimiter=limit=0.95:level=disabled");
  });

  it("supports middle cut-out splice via -filter_complex and computes reduced duration", () => {
    const edit = {
      ...DEFAULT_AUDIO_EDIT_CONFIG,
      cutMiddleEnabled: true,
      cutMiddleStartSec: 2,
      cutMiddleEndSec: 5,
      gainDb: 3,
    };
    expect(computeEditedDurationSec(10, true, 1, 9, edit)).toBeCloseTo(5, 5);

    const args = buildAudioFfmpegArgs(
      "video.mp4",
      "out.mp3",
      {
        ...DEFAULT_AUDIO_OPTIONS,
        targetFormat: "mp3",
        trimEnabled: true,
        trimStartSec: 1,
        trimEndSec: 9,
        edit,
      },
      { sourceTrackIndex: 1, durationSec: 10 }
    );

    expect(args).toContain("-filter_complex");
    const fc = args[args.indexOf("-filter_complex") + 1]!;
    expect(fc).toContain("[0:a:1]atrim=start=1.000:end=2.000");
    expect(fc).toContain("[0:a:1]atrim=start=5.000:end=9.000");
    expect(fc).toContain("concat=n=2:v=0:a=1");
    expect(fc).toContain("volume=3.0dB");
    expect(args).toContain("[aout]");
  });

  it("builds sequential concat and simultaneous amix arguments cleanly", () => {
    const concatArgs = buildMergeAudioFfmpegArgs(
      ["a.wav", "b.mp3"],
      "joined.opus",
      "concat",
      { ...DEFAULT_AUDIO_OPTIONS, targetFormat: "opus" }
    );
    expect(concatArgs.join(" ")).toContain("concat=n=2:v=0:a=1[merged]");

    const mixArgs = buildMergeAudioFfmpegArgs(
      ["voice.wav", "bgm.mp3"],
      "mixed.mp3",
      "mix",
      { ...DEFAULT_AUDIO_OPTIONS, targetFormat: "mp3", edit: { ...DEFAULT_AUDIO_EDIT_CONFIG, ...AUDIO_EDIT_PRESETS[0]!.patch } }
    );
    expect(mixArgs.join(" ")).toContain("amix=inputs=2:duration=longest");
    expect(mixArgs.join(" ")).toContain("loudnorm=I=-16");
  });

  it("exposes a composable PipelineStep wrapper", async () => {
    const ac = new AbortController();
    const step = createAudioFilterPipelineStep({
      ...DEFAULT_AUDIO_EDIT_CONFIG,
      reverse: true,
    });
    const out = await step.execute(["highpass=f=80"], { signal: ac.signal });
    expect(out).toEqual(["highpass=f=80", "areverse"]);
  });
});

describe("Video Audio Stream Copy Assessment", () => {
  it("allows lossless stream copy only when container codec matches and no edits are active", () => {
    const direct = assessAudioStreamCopy("aac", "original", false);
    expect(direct.canCopy).toBe(true);
    expect(direct.resolvedFormat).toBe("aac");
    expect(direct.extension).toBe("m4a");

    const matchingTarget = assessAudioStreamCopy("opus", "opus", false);
    expect(matchingTarget.canCopy).toBe(true);

    const editedCopyDisabled = assessAudioStreamCopy("aac", "original", true);
    expect(editedCopyDisabled.canCopy).toBe(false);

    const transcodeDifferent = assessAudioStreamCopy("aac", "mp3", false);
    expect(transcodeDifferent.canCopy).toBe(false);
    expect(transcodeDifferent.resolvedFormat).toBe("mp3");
  });
});
