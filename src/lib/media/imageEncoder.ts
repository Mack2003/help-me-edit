import type { PipelineStep } from "@/lib/pipeline/pipelineComposer";

export type EncodableImageFormat = "webp" | "jpeg" | "png" | "avif";

export interface ImageEncodeOptions {
  format: EncodableImageFormat;
  quality: number; // 1..100
  lossless?: boolean;
  backgroundHex?: string; // used to flatten alpha when encoding opaque JPEG
}

export interface EncodedImageOutput {
  buffer: ArrayBuffer;
  blob: Blob;
  mime: string;
  extension: string;
  width: number;
  height: number;
}

export function mimeForImageFormat(format: EncodableImageFormat): string {
  switch (format) {
    case "webp":
      return "image/webp";
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "avif":
      return "image/avif";
  }
}

export function extensionForImageFormat(format: EncodableImageFormat): string {
  return format === "jpeg" ? "jpg" : format;
}

function flattenAlphaForJpeg(imageData: ImageData, hex = "#ffffff"): ImageData {
  const clean = hex.replace("#", "").trim();
  const bgR = /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean.slice(0, 2), 16) : 255;
  const bgG = /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean.slice(2, 4), 16) : 255;
  const bgB = /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean.slice(4, 6), 16) : 255;

  const src = imageData.data;
  let hasAlpha = false;
  for (let i = 3; i < src.length; i += 4) {
    if ((src[i] ?? 255) < 255) {
      hasAlpha = true;
      break;
    }
  }
  if (!hasAlpha) return imageData;

  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < src.length; i += 4) {
    const a = (src[i + 3] ?? 255) / 255;
    out[i] = Math.round((src[i] ?? 0) * a + bgR * (1 - a));
    out[i + 1] = Math.round((src[i + 1] ?? 0) * a + bgG * (1 - a));
    out[i + 2] = Math.round((src[i + 2] ?? 0) * a + bgB * (1 - a));
    out[i + 3] = 255;
  }
  return new ImageData(out, imageData.width, imageData.height);
}

/**
 * Encodes an RGBA ImageData buffer to WebP, JPEG, PNG, or AVIF on-device using
 * lazy-loaded @jsquash/* WASM encoders (or OffscreenCanvas fallback where needed).
 */
export async function encodeImageDataToFormat(
  imageData: ImageData,
  options: ImageEncodeOptions
): Promise<EncodedImageOutput> {
  const q = Math.max(10, Math.min(100, Math.round(options.quality)));
  const lossless = Boolean(options.lossless);
  const prepared =
    options.format === "jpeg"
      ? flattenAlphaForJpeg(imageData, options.backgroundHex)
      : imageData;

  let buffer: ArrayBuffer;
  switch (options.format) {
    case "webp": {
      const { encode } = await import("@jsquash/webp");
      buffer = await encode(prepared, {
        quality: lossless ? 100 : q,
        lossless: lossless ? 1 : 0,
      });
      break;
    }
    case "jpeg": {
      const { encode } = await import("@jsquash/jpeg");
      buffer = await encode(prepared, { quality: q });
      break;
    }
    case "png": {
      const { encode } = await import("@jsquash/png");
      buffer = await encode(prepared);
      break;
    }
    case "avif": {
      const { encode } = await import("@jsquash/avif");
      buffer = await encode(prepared, {
        quality: lossless ? 100 : q,
        lossless,
      });
      break;
    }
  }

  const mime = mimeForImageFormat(options.format);
  return {
    buffer,
    blob: new Blob([buffer], { type: mime }),
    mime,
    extension: extensionForImageFormat(options.format),
    width: prepared.width,
    height: prepared.height,
  };
}

/**
 * Reusable composable pipeline step that encodes any transformed ImageData
 * into WebP, JPEG, PNG, or AVIF cleanly inside custom multi-feature workflows.
 */
export function createImageEncodePipelineStep(
  options: ImageEncodeOptions
): PipelineStep<ImageData, EncodedImageOutput> {
  return {
    id: `encode:${options.format}:q${options.quality}`,
    label: `Encode ${options.format.toUpperCase()}`,
    execute: (imgData) => encodeImageDataToFormat(imgData, options),
  };
}
