import type { PipelineStep } from "@/lib/pipeline/pipelineComposer";

export type AudioLoudnessPreset =
  | "none"
  | "streaming-14"
  | "podcast-16"
  | "broadcast-23"
  | "dynaudnorm";

export type AudioCompressorPreset = "none" | "vocal" | "broadcast" | "punch";
export type AudioFadeCurve = "qsin" | "tri" | "exp" | "log";
export type AudioDenoiseMode = "none" | "light" | "moderate";
export type AudioTrimSilenceMode = "none" | "edges" | "all-pauses";
export type AudioEchoPreset = "none" | "room" | "hall" | "slapback";
export type AudioFxPresetId =
  | "custom"
  | "podcast-voice"
  | "music-master"
  | "clean-lecture"
  | "slowed-reverb"
  | "fast-recap";

export interface AudioEditPipelineConfig {
  // Section 1: Cut, Timing & Pitch
  cutMiddleEnabled: boolean;
  cutMiddleStartSec: number;
  cutMiddleEndSec: number;
  reverse: boolean;
  speed: number; // 0.5 .. 2.0
  preservePitch: boolean;
  pitchSemitones: number; // -12 .. +12

  // Section 2: Gain, Fades & Broadcast Loudness
  gainDb: number; // -24 .. +24
  fadeInSec: number; // 0 .. 15
  fadeOutSec: number; // 0 .. 15
  fadeCurve: AudioFadeCurve;
  normalizeMode: AudioLoudnessPreset;
  compressorMode: AudioCompressorPreset;
  limiterEnabled: boolean;

  // Section 3: EQ, Restoration & Silence Removal
  bassDb: number; // -12 .. +12
  midDb: number; // -12 .. +12
  trebleDb: number; // -12 .. +12
  highpassHz: 0 | 80 | 120;
  lowpassHz: 0 | 8000 | 12000;
  denoiseMode: AudioDenoiseMode;
  trimSilenceMode: AudioTrimSilenceMode;

  // Section 4: Stereo Width & Spatial FX
  stereoWidth: number; // 0 .. 2.0 (1.0 = original)
  echoMode: AudioEchoPreset;
}

export const DEFAULT_AUDIO_EDIT_CONFIG: AudioEditPipelineConfig = {
  cutMiddleEnabled: false,
  cutMiddleStartSec: 1,
  cutMiddleEndSec: 2,
  reverse: false,
  speed: 1,
  preservePitch: true,
  pitchSemitones: 0,
  gainDb: 0,
  fadeInSec: 0,
  fadeOutSec: 0,
  fadeCurve: "qsin",
  normalizeMode: "none",
  compressorMode: "none",
  limiterEnabled: false,
  bassDb: 0,
  midDb: 0,
  trebleDb: 0,
  highpassHz: 0,
  lowpassHz: 0,
  denoiseMode: "none",
  trimSilenceMode: "none",
  stereoWidth: 1,
  echoMode: "none",
};

export interface AudioPresetDefinition {
  id: Exclude<AudioFxPresetId, "custom">;
  label: string;
  description: string;
  patch: Partial<AudioEditPipelineConfig>;
}

export const AUDIO_EDIT_PRESETS: AudioPresetDefinition[] = [
  {
    id: "podcast-voice",
    label: "Podcast Voice",
    description: "80 Hz rumble cut, light denoise, vocal compression & -16 LUFS loudness",
    patch: {
      ...DEFAULT_AUDIO_EDIT_CONFIG,
      highpassHz: 80,
      denoiseMode: "light",
      compressorMode: "vocal",
      normalizeMode: "podcast-16",
      midDb: 2,
      trebleDb: 1.5,
    },
  },
  {
    id: "music-master",
    label: "Music Master",
    description: "Warm bass/clarity tilt, punch compression, -14 LUFS & true-peak limiter",
    patch: {
      ...DEFAULT_AUDIO_EDIT_CONFIG,
      bassDb: 2.5,
      trebleDb: 1.5,
      compressorMode: "punch",
      normalizeMode: "streaming-14",
      limiterEnabled: true,
    },
  },
  {
    id: "clean-lecture",
    label: "Clean Speech",
    description: "120 Hz rumble & 12 kHz hiss cut, denoise, auto-trim long pauses",
    patch: {
      ...DEFAULT_AUDIO_EDIT_CONFIG,
      highpassHz: 120,
      lowpassHz: 12000,
      denoiseMode: "moderate",
      trimSilenceMode: "all-pauses",
      normalizeMode: "podcast-16",
    },
  },
  {
    id: "slowed-reverb",
    label: "Slowed + Reverb",
    description: "0.85x coupled pitch rate, warm low end, and atmospheric hall tail",
    patch: {
      ...DEFAULT_AUDIO_EDIT_CONFIG,
      speed: 0.85,
      preservePitch: false,
      bassDb: 2,
      echoMode: "hall",
    },
  },
  {
    id: "fast-recap",
    label: "Fast Recap 1.25x",
    description: "Natural pitch 1.25x speed-up with leading/trailing silence trim",
    patch: {
      ...DEFAULT_AUDIO_EDIT_CONFIG,
      speed: 1.25,
      preservePitch: true,
      trimSilenceMode: "edges",
      normalizeMode: "podcast-16",
    },
  },
];

export function hasActiveAudioEdits(config: AudioEditPipelineConfig): boolean {
  return (
    config.cutMiddleEnabled ||
    config.reverse ||
    Math.abs(config.speed - 1) > 0.005 ||
    config.pitchSemitones !== 0 ||
    Math.abs(config.gainDb) > 0.05 ||
    config.fadeInSec > 0.01 ||
    config.fadeOutSec > 0.01 ||
    config.normalizeMode !== "none" ||
    config.compressorMode !== "none" ||
    config.limiterEnabled ||
    Math.abs(config.bassDb) > 0.05 ||
    Math.abs(config.midDb) > 0.05 ||
    Math.abs(config.trebleDb) > 0.05 ||
    config.highpassHz !== 0 ||
    config.lowpassHz !== 0 ||
    config.denoiseMode !== "none" ||
    config.trimSilenceMode !== "none" ||
    Math.abs(config.stereoWidth - 1) > 0.02 ||
    config.echoMode !== "none"
  );
}

/**
 * Breaks any positive tempo multiplier into safe chained [0.5, 2.0] FFmpeg atempo steps.
 */
export function buildAtempoChain(rate: number): string[] {
  const safe = Math.max(0.25, Math.min(4.0, rate));
  if (Math.abs(safe - 1) < 0.002) return [];

  const steps: string[] = [];
  let remaining = safe;
  while (remaining > 2.0 + 1e-4) {
    steps.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5 - 1e-4) {
    steps.push("atempo=0.5");
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1) >= 0.002) {
    steps.push(`atempo=${remaining.toFixed(4)}`);
  }
  return steps;
}

/**
 * Builds deterministic FFmpeg `-af` filters matching compiled `@ffmpeg/core-mt` filters.
 */
export function buildAudioFilterChain(
  config: AudioEditPipelineConfig,
  context: {
    effectiveDurationSec?: number;
    inputSampleRate?: number;
  } = {}
): string[] {
  const filters: string[] = [];
  const baseSr = Math.max(8000, context.inputSampleRate ?? 48000);

  // 1. Sub-bass rumble & high-frequency hiss shaping
  if (config.highpassHz > 0) {
    filters.push(`highpass=f=${config.highpassHz}`);
  }
  if (config.lowpassHz > 0) {
    filters.push(`lowpass=f=${config.lowpassHz}`);
  }

  // 2. Spectral noise reduction
  if (config.denoiseMode === "light") {
    filters.push("afftdn=nr=10:nf=-25");
  } else if (config.denoiseMode === "moderate") {
    filters.push("afftdn=nr=18:nf=-20");
  }

  // 3. Dead-air silence trimming
  if (config.trimSilenceMode === "edges") {
    filters.push(
      "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB",
      "areverse",
      "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB",
      "areverse"
    );
  } else if (config.trimSilenceMode === "all-pauses") {
    filters.push(
      "silenceremove=start_periods=1:start_silence=0.05:start_threshold=-44dB:stop_periods=-1:stop_duration=0.55:stop_threshold=-42dB"
    );
  }

  // 4. 3-band musical EQ
  if (Math.abs(config.bassDb) >= 0.1) {
    filters.push(`bass=g=${config.bassDb.toFixed(1)}:f=110:w=0.6`);
  }
  if (Math.abs(config.midDb) >= 0.1) {
    filters.push(`equalizer=f=1000:t=q:w=1.0:g=${config.midDb.toFixed(1)}`);
  }
  if (Math.abs(config.trebleDb) >= 0.1) {
    filters.push(`treble=g=${config.trebleDb.toFixed(1)}:f=6000:w=0.6`);
  }

  // 5. Dynamic range compression
  if (config.compressorMode === "vocal") {
    filters.push("acompressor=threshold=-20dB:ratio=3.5:attack=12:release=120:makeup=3dB");
  } else if (config.compressorMode === "broadcast") {
    filters.push("acompressor=threshold=-18dB:ratio=5:attack=8:release=90:makeup=4dB");
  } else if (config.compressorMode === "punch") {
    filters.push("acompressor=threshold=-16dB:ratio=2.8:attack=20:release=150:makeup=2dB");
  }

  // 6. Time-stretch speed & semitone pitch shift
  const safeSpeed = Math.max(0.5, Math.min(2.0, config.speed || 1));
  const safeSemis = Math.max(-12, Math.min(12, Math.round(config.pitchSemitones || 0)));

  if (!config.preservePitch && safeSemis === 0) {
    if (Math.abs(safeSpeed - 1) >= 0.005) {
      filters.push(`asetrate=${Math.round(baseSr * safeSpeed)}`, `aresample=${baseSr}`);
    }
  } else {
    let tempoFactor = safeSpeed;
    if (safeSemis !== 0) {
      const pitchRatio = Math.pow(2, safeSemis / 12);
      filters.push(`asetrate=${Math.round(baseSr * pitchRatio)}`, `aresample=${baseSr}`);
      tempoFactor = safeSpeed / pitchRatio;
    }
    filters.push(...buildAtempoChain(tempoFactor));
  }

  // 7. Reverse playback
  if (config.reverse) {
    filters.push("areverse");
  }

  // 8. Spatial echo / reverb ambience
  if (config.echoMode === "room") {
    filters.push("aecho=0.8:0.85:40|65:0.25|0.18");
  } else if (config.echoMode === "hall") {
    filters.push("aecho=0.75:0.88:95|180:0.42|0.28");
  } else if (config.echoMode === "slapback") {
    filters.push("aecho=0.85:0.8:120:0.35");
  }

  // 9. Stereo width imaging
  if (Math.abs(config.stereoWidth - 1) >= 0.03) {
    const w = Math.max(0, Math.min(2.0, config.stereoWidth));
    filters.push(`stereotools=mlev=1:slev=${w.toFixed(2)}`);
  }

  // 10. Fade In & Fade Out (computed over speed-adjusted edited duration when available)
  if (config.fadeInSec > 0.05) {
    filters.push(
      `afade=t=in:st=0:d=${config.fadeInSec.toFixed(2)}:curve=${config.fadeCurve}`
    );
  }
  if (config.fadeOutSec > 0.05 && typeof context.effectiveDurationSec === "number") {
    const scaledDur = context.effectiveDurationSec / safeSpeed;
    if (scaledDur > 0.15) {
      const fadeDur = Math.min(config.fadeOutSec, scaledDur);
      const fadeStart = Math.max(0, scaledDur - fadeDur);
      filters.push(
        `afade=t=out:st=${fadeStart.toFixed(2)}:d=${fadeDur.toFixed(2)}:curve=${config.fadeCurve}`
      );
    }
  }

  // 11. Manual gain trim
  if (Math.abs(config.gainDb) >= 0.1) {
    filters.push(`volume=${config.gainDb.toFixed(1)}dB`);
  }

  // 12. Broadcast / Streaming loudness normalization & peak limiter
  if (config.normalizeMode === "streaming-14") {
    filters.push("loudnorm=I=-14:TP=-1.5:LRA=11");
  } else if (config.normalizeMode === "podcast-16") {
    filters.push("loudnorm=I=-16:TP=-1.5:LRA=9");
  } else if (config.normalizeMode === "broadcast-23") {
    filters.push("loudnorm=I=-23:TP=-2.0:LRA=7");
  } else if (config.normalizeMode === "dynaudnorm") {
    filters.push("dynaudnorm=f=150:g=15");
  }

  if (config.limiterEnabled) {
    filters.push("alimiter=limit=0.95:level=disabled");
  }

  return filters;
}

/**
 * Computes resulting duration after optional Trim and Cut-Middle removal (prior to speed scaling).
 */
export function computeEditedDurationSec(
  sourceDurationSec: number | undefined,
  trimEnabled: boolean,
  trimStartSec: number,
  trimEndSec: number | undefined,
  edit: AudioEditPipelineConfig
): number | undefined {
  if (typeof sourceDurationSec !== "number" || sourceDurationSec <= 0) {
    return undefined;
  }
  const winStart = trimEnabled ? Math.max(0, trimStartSec) : 0;
  const winEnd =
    trimEnabled && typeof trimEndSec === "number" && trimEndSec > winStart
      ? Math.min(sourceDurationSec, trimEndSec)
      : sourceDurationSec;
  let span = Math.max(0, winEnd - winStart);

  if (edit.cutMiddleEnabled && edit.cutMiddleEndSec > edit.cutMiddleStartSec) {
    const cutS = Math.max(winStart, edit.cutMiddleStartSec);
    const cutE = Math.min(winEnd, edit.cutMiddleEndSec);
    if (cutE > cutS) {
      span = Math.max(0.05, span - (cutE - cutS));
    }
  }
  return span;
}

/**
 * Builds an FFmpeg `-filter_complex` graph that removes an unwanted middle segment
 * (`[cutMiddleStartSec, cutMiddleEndSec]`) within the active trim bounds, then applies
 * the post-cut DSP filter chain cleanly.
 */
export function buildCutOutFilterComplex(opts: {
  sourceTrackSpecifier: string; // e.g., "0:a" or "0:a:1"
  trimEnabled: boolean;
  trimStartSec: number;
  trimEndSec?: number;
  cutStartSec: number;
  cutEndSec: number;
  afterFilters: string[];
}): { filterComplex: string; outputPad: string } {
  const winStart = opts.trimEnabled ? Math.max(0, opts.trimStartSec) : 0;
  const winEnd =
    opts.trimEnabled && typeof opts.trimEndSec === "number" && opts.trimEndSec > winStart
      ? opts.trimEndSec
      : undefined;

  const cutStart = Math.max(winStart, opts.cutStartSec);
  const cutEnd =
    winEnd !== undefined ? Math.min(winEnd, opts.cutEndSec) : opts.cutEndSec;

  const segments: string[] = [];
  const pads: string[] = [];

  if (cutStart > winStart + 0.02) {
    segments.push(
      `[${opts.sourceTrackSpecifier}]atrim=start=${winStart.toFixed(3)}:end=${cutStart.toFixed(3)},asetpts=PTS-STARTPTS[seg0]`
    );
    pads.push("[seg0]");
  }

  const endPart = winEnd !== undefined ? `:end=${winEnd.toFixed(3)}` : "";
  if (winEnd === undefined || cutEnd < winEnd - 0.02) {
    segments.push(
      `[${opts.sourceTrackSpecifier}]atrim=start=${cutEnd.toFixed(3)}${endPart},asetpts=PTS-STARTPTS[seg1]`
    );
    pads.push("[seg1]");
  }

  if (pads.length === 0) {
    segments.push(
      `[${opts.sourceTrackSpecifier}]atrim=start=${winStart.toFixed(3)}${endPart},asetpts=PTS-STARTPTS[seg0]`
    );
    pads.push("[seg0]");
  }

  let tailGraph = "";
  const joinedLabel = pads.length > 1 ? "[joined]" : pads[0]!;
  if (pads.length > 1) {
    segments.push(`${pads.join("")}concat=n=${pads.length}:v=0:a=1[joined]`);
  }

  if (opts.afterFilters.length > 0) {
    tailGraph = `;${joinedLabel}${opts.afterFilters.join(",")}[aout]`;
    return {
      filterComplex: `${segments.join(";")}${tailGraph}`,
      outputPad: "[aout]",
    };
  }

  return {
    filterComplex: segments.join(";"),
    outputPad: joinedLabel,
  };
}

/**
 * Builds a multi-file `-filter_complex` graph to sequentially Join (`concat`)
 * or simultaneous Layer (`amix`) multiple uploaded audio/video tracks, then runs any
 * configured post-FX filter chain over the combined master bus.
 */
export function buildBatchMergeFilterComplex(
  inputCount: number,
  mode: "concat" | "mix",
  afterFilters: string[]
): { filterComplex: string; outputPad: string } {
  const count = Math.max(2, inputCount);
  const prepNodes: string[] = [];
  const pads: string[] = [];

  for (let i = 0; i < count; i += 1) {
    prepNodes.push(
      `[${i}:a]aresample=44100,aformat=sample_fmts=s16:channel_layouts=stereo[m${i}]`
    );
    pads.push(`[m${i}]`);
  }

  const mergeOp =
    mode === "concat"
      ? `${pads.join("")}concat=n=${count}:v=0:a=1[merged]`
      : `${pads.join("")}amix=inputs=${count}:duration=longest:dropout_transition=2:normalize=1[merged]`;

  if (afterFilters.length > 0) {
    return {
      filterComplex: `${prepNodes.join(";")};${mergeOp};[merged]${afterFilters.join(",")}[aout]`,
      outputPad: "[aout]",
    };
  }

  return {
    filterComplex: `${prepNodes.join(";")};${mergeOp}`,
    outputPad: "[merged]",
  };
}

/**
 * Wraps the filter-chain builder as a composable `PipelineStep` so other feature workflows
 * can attach custom post-filters or build multi-stage audio descriptors uniformly.
 */
export function createAudioFilterPipelineStep(
  config: AudioEditPipelineConfig,
  context: { effectiveDurationSec?: number; inputSampleRate?: number } = {}
): PipelineStep<string[], string[]> {
  return {
    id: "audio-filter-chain",
    label: "Audio DSP Filter Chain",
    async execute(existingFilters, ctx) {
      if (ctx.signal.aborted) {
        throw new DOMException("Pipeline aborted", "AbortError");
      }
      const next = buildAudioFilterChain(config, context);
      ctx.onProgress?.(40, "Prepared audio DSP filter graph");
      return [...existingFilters, ...next];
    },
  };
}
