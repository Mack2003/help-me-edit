import { ALL_FORMATS, BlobSource, Input } from "mediabunny";
import type { AudioTargetFormat } from "@/features/audio/types";
import type { PipelineStep } from "@/lib/pipeline/pipelineComposer";

export interface VideoAudioTrackInfo {
  id: number;
  index: number;
  codec: string | null;
  sampleRate: number | null;
  numberOfChannels: number | null;
  languageCode: string | null;
  durationSec: number | null;
  nativeExtension: string;
}

export interface VideoAudioProbeResult {
  hasAudio: boolean;
  tracks: VideoAudioTrackInfo[];
  durationSec?: number;
  width?: number;
  height?: number;
  estimatedFps?: number;
}

export interface StreamCopyAssessment {
  canCopy: boolean;
  resolvedFormat: AudioTargetFormat;
  extension: string;
  mime: string;
  reason: string;
}

function mapCodecToExtension(codec: string | null): {
  ext: string;
  format: AudioTargetFormat;
  mime: string;
  copySupported: boolean;
} {
  const c = (codec ?? "").toLowerCase();
  if (c.includes("aac") || c === "mp4a") {
    return { ext: "m4a", format: "aac", mime: "audio/mp4", copySupported: true };
  }
  if (c.includes("mp3") || c.includes("mp4a.6b")) {
    return { ext: "mp3", format: "mp3", mime: "audio/mpeg", copySupported: true };
  }
  if (c.includes("opus")) {
    return { ext: "opus", format: "opus", mime: "audio/opus", copySupported: true };
  }
  if (c.includes("vorbis")) {
    return { ext: "ogg", format: "ogg", mime: "audio/ogg", copySupported: true };
  }
  if (c.includes("flac")) {
    return { ext: "flac", format: "flac", mime: "audio/flac", copySupported: true };
  }
  if (c.includes("pcm")) {
    return { ext: "wav", format: "wav", mime: "audio/wav", copySupported: true };
  }
  return { ext: "m4a", format: "aac", mime: "audio/mp4", copySupported: false };
}

/**
 * Evaluates whether a video's audio track can be demuxed directly (`-c:a copy`)
 * with zero re-encoding loss, or whether transcoding is required.
 */
export function assessAudioStreamCopy(
  trackCodec: string | null,
  requestedFormat: AudioTargetFormat | "original",
  hasEdits: boolean
): StreamCopyAssessment {
  const mapped = mapCodecToExtension(trackCodec);

  if (hasEdits) {
    const fallbackFormat =
      requestedFormat === "original" ? mapped.format : requestedFormat;
    return {
      canCopy: false,
      resolvedFormat: fallbackFormat,
      extension: fallbackFormat === "aac" ? "m4a" : fallbackFormat,
      mime:
        fallbackFormat === "mp3"
          ? "audio/mpeg"
          : fallbackFormat === "opus"
          ? "audio/opus"
          : fallbackFormat === "wav"
          ? "audio/wav"
          : fallbackFormat === "flac"
          ? "audio/flac"
          : fallbackFormat === "aac"
          ? "audio/mp4"
          : "audio/ogg",
      reason: "Audio edits active — applying lossless decode + DSP filter chain before encoding.",
    };
  }

  if (requestedFormat === "original" && mapped.copySupported) {
    return {
      canCopy: true,
      resolvedFormat: mapped.format,
      extension: mapped.ext,
      mime: mapped.mime,
      reason: `Direct lossless bitstream copy (${(trackCodec ?? mapped.format).toUpperCase()} -> .${mapped.ext}).`,
    };
  }

  if (requestedFormat !== "original" && requestedFormat === mapped.format && mapped.copySupported) {
    return {
      canCopy: true,
      resolvedFormat: requestedFormat,
      extension: mapped.ext,
      mime: mapped.mime,
      reason: `Matching codec detected (${(trackCodec ?? mapped.format).toUpperCase()}) — extracting via fast stream copy.`,
    };
  }

  const target = requestedFormat === "original" ? "mp3" : requestedFormat;
  return {
    canCopy: false,
    resolvedFormat: target,
    extension: target === "aac" ? "m4a" : target,
    mime:
      target === "mp3"
        ? "audio/mpeg"
        : target === "opus"
        ? "audio/opus"
        : target === "wav"
        ? "audio/wav"
        : target === "flac"
        ? "audio/flac"
        : target === "aac"
        ? "audio/mp4"
        : "audio/ogg",
    reason: `Transcoding ${trackCodec ?? "source"} track cleanly to ${target.toUpperCase()}.`,
  };
}

async function probeVideoDurationFallback(file: File): Promise<{
  durationSec?: number;
  width?: number;
  height?: number;
}> {
  if (typeof document === "undefined") return {};
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      const finish = () => {
        const out = {
          durationSec:
            Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined,
          width: video.videoWidth || undefined,
          height: video.videoHeight || undefined,
        };
        video.onloadedmetadata = null;
        video.onerror = null;
        video.src = "";
        resolve(out);
      };
      video.onloadedmetadata = finish;
      video.onerror = () => finish();
      video.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Inspects an uploaded video container (`MP4`, `WebM`, `MKV`, `MOV`) via Mediabunny
 * to discover embedded audio streams before loading FFmpeg WASM.
 */
export async function probeVideoAudioTracks(file: File): Promise<VideoAudioProbeResult> {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });

  try {
    const [audioTracks, primaryVideo, containerDuration] = await Promise.all([
      input.getAudioTracks().catch(() => []),
      input.getPrimaryVideoTrack().catch(() => null),
      input.computeDuration().catch(() => 0),
    ]);

    const tracks: VideoAudioTrackInfo[] = [];
    for (let i = 0; i < audioTracks.length; i += 1) {
      const t = audioTracks[i]!;
      const trackDur = await t.computeDuration().catch(() => containerDuration || 0);
      const mapped = mapCodecToExtension(t.codec);
      tracks.push({
        id: t.id,
        index: i,
        codec: t.codec,
        sampleRate: t.sampleRate || null,
        numberOfChannels: t.numberOfChannels || null,
        languageCode: t.languageCode || null,
        durationSec: trackDur > 0 ? trackDur : null,
        nativeExtension: mapped.ext,
      });
    }

    const packetStats = primaryVideo
      ? await primaryVideo.computePacketStats(45).catch(() => null)
      : null;

    let durationSec = containerDuration > 0 ? containerDuration : undefined;
    let width = primaryVideo?.displayWidth;
    let height = primaryVideo?.displayHeight;

    if (!durationSec || !width || !height) {
      const fallback = await probeVideoDurationFallback(file);
      durationSec = durationSec ?? fallback.durationSec;
      width = width ?? fallback.width;
      height = height ?? fallback.height;
    }

    return {
      hasAudio: tracks.length > 0,
      tracks,
      durationSec,
      width,
      height,
      estimatedFps: packetStats?.averagePacketRate
        ? Math.round(packetStats.averagePacketRate * 10) / 10
        : undefined,
    };
  } finally {
    input.dispose();
  }
}

/**
 * Composable pipeline step wrapping local video audio-track probing.
 */
export function createVideoAudioProbeStep(): PipelineStep<File, VideoAudioProbeResult> {
  return {
    id: "video-audio-probe",
    label: "Probe Video Audio Tracks",
    async execute(file, ctx) {
      if (ctx.signal.aborted) {
        throw new DOMException("Pipeline aborted", "AbortError");
      }
      ctx.onProgress?.(10, "Inspecting video audio streams...");
      return probeVideoAudioTracks(file);
    },
  };
}
