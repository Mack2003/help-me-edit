import { ALL_FORMATS, BlobSource, Input, VideoSampleSink } from "mediabunny";
import type { VideoSceneAnalysis } from "../types/videoBg";
import { detectVideoBackground } from "./backgroundDetector";
import { detectForegroundObjects } from "./foregroundDetector";
import { segmentVideoKeyframe } from "./segmentationEngine";

const ANALYSIS_MAX_DIM = 360;

/**
 * Samples representative frames across a video clip to analyze background type,
 * lighting variation, motion cadence, and primary/multi-object foreground candidates.
 */
export async function analyzeVideoScene(
  file: File,
  preferWebGpu: boolean
): Promise<VideoSceneAnalysis> {
  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });

  try {
    const [videoTrack, durationRaw] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.computeDuration().catch(() => 0),
    ]);

    if (!videoTrack) {
      throw new Error("No video track available for scene analysis.");
    }

    const [origW, origH, stats] = await Promise.all([
      videoTrack.getDisplayWidth(),
      videoTrack.getDisplayHeight(),
      videoTrack.computePacketStats(30).catch(() => null),
    ]);

    const scale = Math.min(1, ANALYSIS_MAX_DIM / Math.max(1, origW, origH));
    const aw = Math.max(16, Math.round((origW * scale) / 2) * 2);
    const ah = Math.max(16, Math.round((origH * scale) / 2) * 2);

    const canvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(aw, ah)
        : (() => {
            const el = document.createElement("canvas");
            el.width = aw;
            el.height = ah;
            return el;
          })();
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable for video analysis.");
    }

    const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 1;
    const ratios = [0.06, 0.3, 0.6, 0.85];
    const timestamps = ratios.map((r) => Math.max(0, Math.min(durationSec * 0.98, durationSec * r)));

    const sink = new VideoSampleSink(videoTrack);
    const sampledFrames: Uint8ClampedArray[] = [];

    for await (const sample of sink.samplesAtTimestamps(timestamps)) {
      if (!sample) continue;
      try {
        ctx.clearRect(0, 0, aw, ah);
        sample.draw(ctx, 0, 0, aw, ah);
        const imgData = ctx.getImageData(0, 0, aw, ah);
        sampledFrames.push(new Uint8ClampedArray(imgData.data));
      } finally {
        sample.close();
      }
    }

    if (sampledFrames.length === 0) {
      for await (const sample of sink.samples(0, Math.min(durationSec, 2))) {
        try {
          ctx.clearRect(0, 0, aw, ah);
          sample.draw(ctx, 0, 0, aw, ah);
          sampledFrames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, aw, ah).data));
          if (sampledFrames.length >= 3) break;
        } finally {
          sample.close();
        }
      }
    }

    if (sampledFrames.length === 0) {
      sampledFrames.push(new Uint8ClampedArray(ctx.getImageData(0, 0, aw, ah).data));
    }

    // Measure inter-frame pixel motion across sampled keyframes
    let motionSum = 0;
    if (sampledFrames.length >= 2) {
      let comparisons = 0;
      for (let k = 1; k < sampledFrames.length; k++) {
        const a = sampledFrames[k - 1]!;
        const b = sampledFrames[k]!;
        let diff = 0;
        for (let i = 0; i < a.length; i += 16) {
          diff +=
            (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) +
              Math.abs((a[i + 1] ?? 0) - (b[i + 1] ?? 0)) +
              Math.abs((a[i + 2] ?? 0) - (b[i + 2] ?? 0))) /
            (3 * 255);
        }
        motionSum += diff / Math.max(1, a.length / 16);
        comparisons++;
      }
      motionSum /= Math.max(1, comparisons);
    }

    const firstFrame = sampledFrames[0]!;
    const background = detectVideoBackground(sampledFrames, aw, ah);
    const segResult = await segmentVideoKeyframe(
      firstFrame,
      aw,
      ah,
      preferWebGpu,
      undefined,
      background
    );
    const foreground = detectForegroundObjects(
      segResult.mask,
      aw,
      ah,
      segResult.confidence
    );

    const limitations: string[] = [];
    if (origW * origH > 1920 * 1080) {
      limitations.push("Resolution exceeds 1080p; 720p is recommended for smooth browser memory.");
    }
    if (background.lightingVariation > 0.3) {
      limitations.push("Notable lighting variation detected across backdrop corners.");
    }
    if (foreground.objectCount > 1) {
      limitations.push("Multiple foreground objects detected; click an object to isolate or toggle it.");
    }
    if (foreground.objectCount === 0) {
      limitations.push("No clear central object isolated automatically; use the keep/remove brush or Chroma Key tolerance.");
    }

    const fps =
      stats &&
      Number.isFinite(stats.averagePacketRate) &&
      stats.averagePacketRate > 0 &&
      stats.averagePacketRate < 240
        ? Math.round(stats.averagePacketRate * 10) / 10
        : null;

    return {
      width: origW,
      height: origH,
      durationSec,
      fps,
      sampledFrameCount: sampledFrames.length,
      motionScore: Number(Math.min(1, motionSum * 4).toFixed(3)),
      background,
      foreground,
      previewRgba: firstFrame,
      limitations,
    };
  } finally {
    input.dispose();
  }
}
