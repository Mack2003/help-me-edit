import {
  extractNormalizedLuma,
  guidedFilterMask,
  morphExtremaFloat,
} from "@/lib/background-removal/maskMath";

export interface AlphaMatteResult {
  alpha: Float32Array;
  trimapCore: Float32Array;
  guideLuma: Float32Array;
}

/**
 * Generates a continuous soft [0..1] alpha matte from an initial segmentation or
 * chroma probability map using explicit 3-zone trimap classification:
 * - Definite foreground core (eroded, locked at 1.0)
 * - Definite background (outside dilated boundary, locked at 0.0)
 * - Uncertain perimeter band (edge-aligned Fast Guided Filter continuous alpha)
 */
export function buildSoftAlphaMatte(
  rawMask: Float32Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  refinementStrength = 72
): AlphaMatteResult {
  const n = width * height;
  const guideLuma = extractNormalizedLuma(rgba, width, height);

  const trimapRadius = refinementStrength >= 50 ? 2 : 1;
  const definiteFg = morphExtremaFloat(rawMask, width, height, trimapRadius, "erode");
  const outerEnvelope = morphExtremaFloat(rawMask, width, height, trimapRadius + 1, "dilate");

  const filterRadius = Math.max(2, Math.round(2 + (refinementStrength / 100) * 4));
  const eps = 0.0025;
  const guided = guidedFilterMask(rawMask, guideLuma, width, height, filterRadius, eps);

  const alpha = new Float32Array(n);
  const weightGuided = Math.min(0.85, 0.35 + (refinementStrength / 100) * 0.5);

  for (let i = 0; i < n; i++) {
    const core = definiteFg[i] ?? 0;
    const env = outerEnvelope[i] ?? 0;
    const raw = rawMask[i] ?? 0;

    if (core >= 0.94) {
      alpha[i] = 1;
    } else if (env <= 0.03) {
      alpha[i] = 0;
    } else {
      const g = guided[i] ?? raw;
      const blended = raw * (1 - weightGuided) + g * weightGuided;
      alpha[i] = blended < 0 ? 0 : blended > 1 ? 1 : blended;
    }
  }

  return { alpha, trimapCore: definiteFg, guideLuma };
}
