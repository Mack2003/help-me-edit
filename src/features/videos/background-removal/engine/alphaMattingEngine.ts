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
 * - Definite foreground core (eroded >= 0.72 OR confident solid foreground >= 0.88, locked at 1.0)
 * - Definite background (outside dilated boundary, locked at 0.0)
 * - Uncertain perimeter band (edge-aligned Fast Guided Filter continuous alpha)
 * - Fine-detail/text mode shrinks trimap & filter radii so 1-3px strokes never fade or smear
 */
export function buildSoftAlphaMatte(
  rawMask: Float32Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  refinementStrength = 72,
  preserveFineDetails = false
): AlphaMatteResult {
  const n = width * height;
  const guideLuma = extractNormalizedLuma(rgba, width, height);

  const trimapRadius = preserveFineDetails ? 1 : refinementStrength >= 50 ? 2 : 1;
  const definiteFg = morphExtremaFloat(rawMask, width, height, trimapRadius, "erode");
  const outerEnvelope = morphExtremaFloat(rawMask, width, height, trimapRadius + 1, "dilate");

  const filterRadius = preserveFineDetails
    ? 1
    : Math.max(2, Math.round(2 + (refinementStrength / 100) * 4));
  const eps = preserveFineDetails ? 0.001 : 0.0025;
  const guided = guidedFilterMask(rawMask, guideLuma, width, height, filterRadius, eps);

  const alpha = new Float32Array(n);
  const weightGuided = preserveFineDetails
    ? 0.25
    : Math.min(0.85, 0.35 + (refinementStrength / 100) * 0.5);
  const solidSnapThresh = preserveFineDetails ? 0.72 : 0.88;

  for (let i = 0; i < n; i++) {
    const core = definiteFg[i] ?? 0;
    const env = outerEnvelope[i] ?? 0;
    const raw = rawMask[i] ?? 0;

    // Lock opaque foreground core cleanly to 1.0 (eliminates semi-transparent / faded body regions)
    if (core >= 0.72 || raw >= solidSnapThresh) {
      alpha[i] = 1;
    } else if (env <= 0.03) {
      alpha[i] = 0;
    } else {
      const g = guided[i] ?? raw;
      let blended = raw * (1 - weightGuided) + g * weightGuided;
      if (blended >= 0.88) blended = 1;
      else if (blended <= 0.05) blended = 0;
      alpha[i] = blended < 0 ? 0 : blended > 1 ? 1 : blended;
    }
  }

  // Promote definite core buffer consistently for downstream feather/despill locks
  const solidCore = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const c = definiteFg[i] ?? 0;
    const r = rawMask[i] ?? 0;
    solidCore[i] = c >= 0.72 || r >= solidSnapThresh ? 1 : c;
  }

  return { alpha, trimapCore: solidCore, guideLuma };
}
