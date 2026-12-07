import type {
  VideoJobOptions,
  VideoResolutionPreset,
  VideoTargetFormat,
} from "@/features/videos/types";

const PRESET_HEIGHTS: Record<Exclude<VideoResolutionPreset, "original" | "custom">, number> = {
  "1080p": 1080,
  "720p": 720,
  "480p": 480,
  "360p": 360,
};

/**
 * Rounds any positive dimension to the nearest even integer >= 2.
 * Required by YUV 4:2:0 video codecs (H.264, VP9, AV1) which reject odd frame sizes.
 */
export function toEvenDimension(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded - 1 || 2;
}

export interface ResolvedVideoDimensions {
  width: number;
  height: number;
  resized: boolean;
}

export function resolveVideoDimensions(
  originalWidth: number,
  originalHeight: number,
  options: VideoJobOptions
): ResolvedVideoDimensions {
  const safeOrigW = toEvenDimension(originalWidth || 1280);
  const safeOrigH = toEvenDimension(originalHeight || 720);

  if (options.resolutionPreset === "original") {
    return { width: safeOrigW, height: safeOrigH, resized: false };
  }

  let targetW = safeOrigW;
  let targetH = safeOrigH;

  if (options.resolutionPreset !== "custom") {
    const presetH = PRESET_HEIGHTS[options.resolutionPreset];
    if (options.preventUpscale && presetH >= safeOrigH) {
      return { width: safeOrigW, height: safeOrigH, resized: false };
    }
    targetH = toEvenDimension(presetH);
    targetW = toEvenDimension((safeOrigW / safeOrigH) * targetH);
  } else {
    const reqW =
      options.customWidth && options.customWidth > 0 ? options.customWidth : undefined;
    const reqH =
      options.customHeight && options.customHeight > 0 ? options.customHeight : undefined;

    if (reqW && reqH) {
      if (options.keepAspectRatio) {
        const ratio = Math.min(reqW / safeOrigW, reqH / safeOrigH);
        targetW = toEvenDimension(safeOrigW * ratio);
        targetH = toEvenDimension(safeOrigH * ratio);
      } else {
        targetW = toEvenDimension(reqW);
        targetH = toEvenDimension(reqH);
      }
    } else if (reqW) {
      targetW = toEvenDimension(reqW);
      targetH = options.keepAspectRatio
        ? toEvenDimension((safeOrigH / safeOrigW) * targetW)
        : safeOrigH;
    } else if (reqH) {
      targetH = toEvenDimension(reqH);
      targetW = options.keepAspectRatio
        ? toEvenDimension((safeOrigW / safeOrigH) * targetH)
        : safeOrigW;
    }

    if (options.preventUpscale && (targetW > safeOrigW || targetH > safeOrigH)) {
      const ratio = Math.min(safeOrigW / targetW, safeOrigH / targetH);
      targetW = toEvenDimension(targetW * ratio);
      targetH = toEvenDimension(targetH * ratio);
    }
  }

  return {
    width: targetW,
    height: targetH,
    resized: targetW !== safeOrigW || targetH !== safeOrigH,
  };
}

export function mimeForVideoTarget(format: VideoTargetFormat): string {
  switch (format) {
    case "mp4":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "mkv":
      return "video/x-matroska";
    case "mov":
      return "video/quicktime";
  }
}

export function buildVideoOutputFilename(
  sanitizedInputName: string,
  targetFormat: VideoTargetFormat,
  mode: VideoJobOptions["mode"]
): string {
  const dotIdx = sanitizedInputName.lastIndexOf(".");
  const stem = dotIdx > 0 ? sanitizedInputName.slice(0, dotIdx) : sanitizedInputName;
  const suffix = mode === "remove-bg" ? "-cutout" : "";
  return `${stem}${suffix}.${targetFormat}`;
}
