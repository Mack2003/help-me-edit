import { ALL_FORMATS, BlobSource, Input } from "mediabunny";
import type { VideoEligibilityReport } from "@/features/videos/types";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";

const HIGH_RES_THRESHOLD_PIXELS = 1920 * 1080;
const LONG_DURATION_WARNING_SEC = 60;
const HEAVY_FILE_WARNING_BYTES = 300 * 1024 * 1024; // 300 MB

/**
 * Inspects an uploaded video file using Mediabunny metadata/track probing and browser
 * capabilities to determine eligibility for conversion and frame-by-frame background removal.
 */
export async function analyzeVideoEligibility(file: File): Promise<VideoEligibilityReport> {
  const capabilities = await probeCapabilities();
  const gpuBackend: VideoEligibilityReport["gpuBackend"] = capabilities.webGpu
    ? "webgpu"
    : capabilities.webGl2
      ? "webgl2"
      : "cpu-only";

  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });

  try {
    const [videoTrack, audioTrack, durationRaw] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
      input.computeDuration().catch(() => 0),
    ]);

    const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : 0;

    if (!videoTrack) {
      return {
        status: "blocked",
        canDecodeVideo: false,
        canDecodeAudio: Boolean(audioTrack),
        width: 0,
        height: 0,
        durationSec,
        estimatedFps: null,
        hasAudio: Boolean(audioTrack),
        videoCodec: null,
        audioCodec: audioTrack ? await audioTrack.getCodec() : null,
        gpuBackend,
        webCodecsReady: capabilities.webCodecsVideo,
        reasons: ["No video stream found inside this container."],
        recommendations: ["Upload a video file containing at least one video track."],
        suggestedDownscale720p: false,
      };
    }

    const [
      width,
      height,
      videoCodec,
      canDecodeVideo,
      audioCodec,
      canDecodeAudio,
      packetStats,
    ] = await Promise.all([
      videoTrack.getDisplayWidth(),
      videoTrack.getDisplayHeight(),
      videoTrack.getCodec(),
      videoTrack.canDecode().catch(() => false),
      audioTrack ? audioTrack.getCodec() : Promise.resolve(null),
      audioTrack ? audioTrack.canDecode().catch(() => false) : Promise.resolve(true),
      videoTrack.computePacketStats(40).catch(() => null),
    ]);

    const estimatedFps =
      packetStats &&
      Number.isFinite(packetStats.averagePacketRate) &&
      packetStats.averagePacketRate > 0 &&
      packetStats.averagePacketRate < 240
        ? Math.round(packetStats.averagePacketRate * 10) / 10
        : null;

    const reasons: string[] = [];
    const recommendations: string[] = [];
    let status: VideoEligibilityReport["status"] = "eligible";
    let suggestedDownscale720p = false;

    if (durationSec <= 0) {
      status = "blocked";
      reasons.push("Video duration could not be determined or clip has zero length.");
    }

    if (!capabilities.webCodecsVideo) {
      status = status === "blocked" ? "blocked" : "warning";
      reasons.push(
        "WebCodecs is unavailable in this browser; conversion will fall back to slower FFmpeg WASM, and frame-level background removal is blocked."
      );
      recommendations.push("Use desktop Chrome, Edge, Firefox 130+, or Safari 16.4+ for hardware WebCodecs acceleration.");
    } else if (!canDecodeVideo) {
      status = status === "blocked" ? "blocked" : "warning";
      reasons.push(
        `Browser WebCodecs cannot natively decode "${videoCodec ?? "unknown"}" video track.`
      );
      recommendations.push(
        "Standard format conversion can fall back to FFmpeg.wasm; convert to H.264 MP4 before running background removal."
      );
    }

    if (gpuBackend === "cpu-only") {
      status = status === "blocked" ? "blocked" : "warning";
      reasons.push("Neither WebGPU nor WebGL2 GPU delegate is active for fast video segmentation.");
      recommendations.push("Background removal requires WebGL2/WebGPU hardware acceleration.");
    }

    const pixelArea = width * height;
    if (pixelArea > HIGH_RES_THRESHOLD_PIXELS) {
      if (status === "eligible") status = "warning";
      suggestedDownscale720p = true;
      reasons.push(
        `High resolution (${width}×${height}) increases browser memory and per-frame segmentation time.`
      );
      recommendations.push("Downscale to 720p before running background removal for smooth memory usage.");
    }

    if (durationSec > LONG_DURATION_WARNING_SEC) {
      if (status === "eligible") status = "warning";
      reasons.push(
        `Clip duration (${Math.round(durationSec)}s) exceeds the 60s interactive recommendation for browser-side frame segmentation.`
      );
      recommendations.push("Consider testing with clips under 60s or lowering FPS to 24/30 fps.");
    }

    if (file.size > HEAVY_FILE_WARNING_BYTES) {
      if (status === "eligible") status = "warning";
      reasons.push("Large file size (>300 MB) approaches in-memory browser buffer limits.");
      recommendations.push("Use Compact quality preset or 720p resize to keep output size manageable.");
    }

    if (status === "eligible") {
      reasons.push("Codec, dimensions, duration, and GPU backend pass all local processing checks.");
    }

    return {
      status,
      canDecodeVideo,
      canDecodeAudio,
      width,
      height,
      durationSec,
      estimatedFps,
      hasAudio: Boolean(audioTrack),
      videoCodec,
      audioCodec,
      gpuBackend,
      webCodecsReady: capabilities.webCodecsVideo,
      reasons,
      recommendations,
      suggestedDownscale720p,
    };
  } catch {
    return {
      status: "blocked",
      canDecodeVideo: false,
      canDecodeAudio: false,
      width: 0,
      height: 0,
      durationSec: 0,
      estimatedFps: null,
      hasAudio: false,
      videoCodec: null,
      audioCodec: null,
      gpuBackend,
      webCodecsReady: capabilities.webCodecsVideo,
      reasons: ["Failed to demux video container metadata."],
      recommendations: ["Verify the file is a valid MP4, WebM, MKV, or MOV recording."],
      suggestedDownscale720p: false,
    };
  } finally {
    input.dispose();
  }
}
