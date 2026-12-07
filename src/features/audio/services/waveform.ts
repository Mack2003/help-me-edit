import type { AudioInspection } from "@/features/audio/types";

const MAX_WAVEFORM_DECODE_BYTES = 45 * 1024 * 1024; // Avoid decoding huge >45MB files into RAM just for visual bars
const BAR_COUNT = 48;

function extractPeaks(channelData: Float32Array, barCount: number): number[] {
  if (channelData.length === 0) return Array(barCount).fill(0.15);

  const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
  const raw: number[] = [];
  let maxPeak = 0.001;

  for (let i = 0; i < barCount; i += 1) {
    const start = i * blockSize;
    const end = Math.min(channelData.length, start + blockSize);
    let peak = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += step) {
      const abs = Math.abs(channelData[j] ?? 0);
      if (abs > peak) peak = abs;
    }
    if (peak > maxPeak) maxPeak = peak;
    raw.push(peak);
  }

  return raw.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)));
}

async function probeDurationViaElement(file: File): Promise<number | undefined> {
  if (typeof document === "undefined") return undefined;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<number | undefined>((resolve) => {
      const audio = document.createElement("audio");
      audio.preload = "metadata";
      const cleanup = () => {
        audio.onloadedmetadata = null;
        audio.onerror = null;
        audio.src = "";
      };
      audio.onloadedmetadata = () => {
        const dur = Number.isFinite(audio.duration) ? audio.duration : undefined;
        cleanup();
        resolve(dur);
      };
      audio.onerror = () => {
        cleanup();
        resolve(undefined);
      };
      audio.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Inspects an uploaded audio file for duration, sample rate, channel count, and
 * lightweight waveform visualization peaks without retaining raw PCM buffers.
 */
export async function inspectAudioFile(file: File): Promise<AudioInspection> {
  const fallbackPeaks = Array.from({ length: BAR_COUNT }, (_, i) =>
    0.2 + 0.5 * Math.abs(Math.sin(i * 0.45))
  );

  if (file.size <= MAX_WAVEFORM_DECODE_BYTES && typeof AudioContext !== "undefined") {
    const ctx = new AudioContext();
    try {
      const arrayBuffer = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      const peaks = extractPeaks(decoded.getChannelData(0), BAR_COUNT);
      return {
        durationSec: decoded.duration,
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        peaks,
      };
    } catch {
      // Fall back to <audio> element metadata probe (e.g. Opus/FLAC on browsers lacking decodeAudioData support)
    } finally {
      await ctx.close().catch(() => {});
    }
  }

  const durationSec = await probeDurationViaElement(file);
  return {
    durationSec,
    peaks: fallbackPeaks,
  };
}
