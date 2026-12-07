import type { MatteProfile } from "../types/background-removal";
import {
  extractNormalizedLuma,
  fillSmallInteriorHoles,
  guidedFilterMask,
  removeSmallForegroundIslands,
} from "../utils/mask-processing";

export interface RefinedMatteResult {
  mask: Float32Array;
  decontaminatedRgba: Uint8ClampedArray;
  componentCount: number;
}

/**
 * Refines an edge-transition band while keeping solid core interiors (>0.92)
 * and solid backgrounds (<0.05) locked to avoid blurry halo softening.
 */
function applySelectiveBoundaryGuidedRefine(
  mask: Float32Array,
  guideLuma: Float32Array,
  width: number,
  height: number,
  radius: number,
  eps: number,
  sharpEdges: boolean
): Float32Array {
  const guided = guidedFilterMask(mask, guideLuma, width, height, radius, eps);
  const n = mask.length;
  const out = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const orig = mask[i] ?? 0;
    const g = guided[i] ?? orig;

    if (orig >= 0.96 || orig <= 0.03) {
      // Keep deep interior & deep background stable unless guided edge crosses closely
      out[i] = Math.abs(g - orig) < 0.08 ? orig : orig * 0.7 + g * 0.3;
    } else {
      // Active boundary zone: favor edge-aligned guided alpha
      let val = orig * 0.25 + g * 0.75;
      if (sharpEdges) {
        // Gentle S-curve tightens cartoon/product outlines to crisp anti-aliased edge
        val = val <= 0.16 ? 0 : val >= 0.86 ? 1 : (val - 0.16) / 0.7;
      }
      out[i] = val < 0 ? 0 : val > 1 ? 1 : val;
    }
  }

  return out;
}

/**
 * Performs targeted edge color decontamination ONLY at semi-transparent boundary pixels
 * (0.04 < alpha < 0.90) by borrowing the nearest clean foreground color within a 3px
 * neighborhood. Opaque interior pixels remain 100% bit-for-bit identical to Original RGB.
 */
function decontaminateEdgeColors(
  rgba: Uint8ClampedArray,
  mask: Float32Array,
  width: number,
  height: number,
  strength: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (strength <= 0) return out;

  const radius = 3;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const a = mask[idx] ?? 0;
      if (a <= 0.04 || a >= 0.9) continue;

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let wSum = 0;

      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);

      for (let ny = y0; ny <= y1; ny++) {
        for (let nx = x0; nx <= x1; nx++) {
          const nIdx = ny * width + nx;
          const na = mask[nIdx] ?? 0;
          if (na >= 0.88) {
            const np = nIdx * 4;
            sumR += (rgba[np] ?? 0) * na;
            sumG += (rgba[np + 1] ?? 0) * na;
            sumB += (rgba[np + 2] ?? 0) * na;
            wSum += na;
          }
        }
      }

      if (wSum > 0) {
        const fgR = sumR / wSum;
        const fgG = sumG / wSum;
        const fgB = sumB / wSum;
        // Decontaminate stronger as alpha approaches lower semi-transparent fringe
        const blend = Math.min(strength, (1 - a) * strength);
        const p = idx * 4;
        out[p] = Math.round((rgba[p] ?? 0) * (1 - blend) + fgR * blend);
        out[p + 1] = Math.round((rgba[p + 1] ?? 0) * (1 - blend) + fgG * blend);
        out[p + 2] = Math.round((rgba[p + 2] ?? 0) * (1 - blend) + fgB * blend);
      }
    }
  }

  return out;
}

/**
 * Multi-step matte enhancement pipeline tailored to subject category:
 * 1) Connected-component speckle cleanup (preserves thin foreground strands)
 * 2) Small interior dropout hole filling
 * 3) Original-image-guided edge alpha matting (continuous 0..1)
 * 4) Edge-only color spill decontamination preserving original opaque RGB
 */
export function refineAlphaMatte(
  rawMask: Float32Array,
  originalRgba: Uint8ClampedArray,
  width: number,
  height: number,
  profile: MatteProfile
): RefinedMatteResult {
  const { cleaned, componentCount } = removeSmallForegroundIslands(
    rawMask,
    width,
    height,
    profile === "illustration-sharp" ? 0.42 : 0.35
  );

  const holeCleaned = fillSmallInteriorHoles(
    cleaned,
    width,
    height,
    0.5,
    profile === "product-crisp"
      ? Math.max(64, Math.floor(width * height * 0.005))
      : Math.max(32, Math.floor(width * height * 0.0025))
  );

  const luma = extractNormalizedLuma(originalRgba, width, height);

  const isSharp = profile === "illustration-sharp" || profile === "product-crisp";
  const radius =
    profile === "portrait-soft"
      ? Math.max(4, Math.min(10, Math.round(Math.max(width, height) / 140)))
      : profile === "illustration-sharp"
        ? 2
        : 4;
  const eps = profile === "portrait-soft" ? 0.004 : 0.0015;

  const refinedMask = applySelectiveBoundaryGuidedRefine(
    holeCleaned,
    luma,
    width,
    height,
    radius,
    eps,
    isSharp
  );

  const decontamStrength =
    profile === "portrait-soft"
      ? 0.65
      : profile === "chroma-assisted"
        ? 0.72
        : profile === "illustration-sharp"
          ? 0.2
          : 0.45;

  const decontaminatedRgba = decontaminateEdgeColors(
    originalRgba,
    refinedMask,
    width,
    height,
    decontamStrength
  );

  return {
    mask: refinedMask,
    decontaminatedRgba,
    componentCount,
  };
}
