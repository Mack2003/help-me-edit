import type { ImageJobOptions, ImageTargetFormat } from "@/features/images/types";

export interface TargetDimensions {
  width: number;
  height: number;
  resized: boolean;
}

/**
 * Computes safe, aspect-locked target dimensions from original image bounds.
 */
export function resolveTargetDimensions(
  originalWidth: number,
  originalHeight: number,
  options: ImageJobOptions
): TargetDimensions {
  const safeOrigW = Math.max(1, Math.round(originalWidth));
  const safeOrigH = Math.max(1, Math.round(originalHeight));

  if (options.resizeMode === "original") {
    return { width: safeOrigW, height: safeOrigH, resized: false };
  }

  let targetW = safeOrigW;
  let targetH = safeOrigH;

  if (options.resizeMode === "percentage") {
    const scale = Math.max(1, Math.min(400, options.percentage)) / 100;
    targetW = Math.max(1, Math.round(safeOrigW * scale));
    targetH = Math.max(1, Math.round(safeOrigH * scale));
  } else {
    const reqW = options.width && options.width > 0 ? Math.round(options.width) : undefined;
    const reqH = options.height && options.height > 0 ? Math.round(options.height) : undefined;

    if (reqW && reqH) {
      if (options.keepAspectRatio && options.fitMode === "contain") {
        const ratio = Math.min(reqW / safeOrigW, reqH / safeOrigH);
        targetW = Math.max(1, Math.round(safeOrigW * ratio));
        targetH = Math.max(1, Math.round(safeOrigH * ratio));
      } else {
        targetW = reqW;
        targetH = reqH;
      }
    } else if (reqW) {
      targetW = reqW;
      targetH = options.keepAspectRatio
        ? Math.max(1, Math.round((safeOrigH / safeOrigW) * reqW))
        : safeOrigH;
    } else if (reqH) {
      targetH = reqH;
      targetW = options.keepAspectRatio
        ? Math.max(1, Math.round((safeOrigW / safeOrigH) * reqH))
        : safeOrigW;
    }
  }

  if (options.preventUpscale && (targetW > safeOrigW || targetH > safeOrigH)) {
    const downscale = Math.min(safeOrigW / targetW, safeOrigH / targetH);
    targetW = Math.max(1, Math.round(targetW * downscale));
    targetH = Math.max(1, Math.round(targetH * downscale));
  }

  return {
    width: targetW,
    height: targetH,
    resized: targetW !== safeOrigW || targetH !== safeOrigH,
  };
}

export function buildOutputFilename(
  sanitizedInputName: string,
  targetFormat: ImageTargetFormat,
  mode: ImageJobOptions["mode"]
): string {
  const dotIdx = sanitizedInputName.lastIndexOf(".");
  const stem = dotIdx > 0 ? sanitizedInputName.slice(0, dotIdx) : sanitizedInputName;
  const suffix = mode === "remove-bg" ? "-cutout" : "";
  const ext = targetFormat === "jpeg" ? "jpg" : targetFormat;
  return `${stem}${suffix}.${ext}`;
}
