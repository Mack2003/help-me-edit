import type { VideoBgStyle, VideoTargetFormat } from "@/features/videos/types";
import type { EngineError } from "@/types/media";
import type { VideoExportCapability } from "../types/videoBg";

/**
 * Probes browser WebCodecs support for VP9 encoding used with Mediabunny's
 * dual-plane WebM/Matroska alpha transparency muxing.
 */
export async function probeTransparentExportCapability(): Promise<VideoExportCapability> {
  if (typeof VideoEncoder === "undefined") {
    return {
      supportsTransparentWebm: false,
      supportsTransparentMkv: false,
      recommendedTransparentFormat: null,
      warning: "Transparent video export requires WebCodecs VideoEncoder support.",
    };
  }

  let vp9Supported = false;
  try {
    const check = await VideoEncoder.isConfigSupported({
      codec: "vp09.00.10.08",
      width: 640,
      height: 360,
      bitrate: 1_000_000,
    });
    vp9Supported = Boolean(check.supported);
  } catch {
    vp9Supported = false;
  }

  return {
    supportsTransparentWebm: vp9Supported,
    supportsTransparentMkv: vp9Supported,
    recommendedTransparentFormat: vp9Supported ? "webm" : null,
    warning: vp9Supported
      ? undefined
      : "This browser lacks WebCodecs VP9 encoding needed for true alpha transparency; switch Background Replacement to Solid Color or Blur for MP4 export.",
  };
}

/**
 * Validates and resolves container + alpha options cleanly so we NEVER export
 * an opaque black MP4 claiming alpha transparency.
 */
export function resolveVideoExportTarget(
  requestedFormat: VideoTargetFormat,
  bgStyle: VideoBgStyle
): { format: VideoTargetFormat; keepAlpha: boolean } {
  if (bgStyle !== "transparent") {
    return { format: requestedFormat, keepAlpha: false };
  }

  if (requestedFormat === "webm" || requestedFormat === "mkv") {
    return { format: requestedFormat, keepAlpha: true };
  }

  // Transparent background defaults cleanly to WebM (VP9 + alpha) rather than fake black MP4
  return { format: "webm", keepAlpha: true };
}

export function assertTransparentExportSupported(cap: VideoExportCapability): void {
  if (!cap.supportsTransparentWebm) {
    throw {
      code: "CODEC_UNAVAILABLE",
      message:
        cap.warning ??
        "True alpha-channel video export (WebM VP9) is not supported in this browser.",
      recoverable: true,
      suggestion: "Select Solid Color or Blurred background replacement for MP4 export.",
    } satisfies EngineError;
  }
}
