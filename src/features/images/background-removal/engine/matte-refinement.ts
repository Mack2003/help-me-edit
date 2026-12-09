import type { MatteProfile, UniformBackdropType } from "../types/background-removal";
import {
  cleanInteriorPocketsColorAware,
  extractExteriorBgPalette,
  extractNormalizedLuma,
  guidedFilterMask,
  morphExtremaFloat,
  nearestPaletteRgb,
  redmeanDistance,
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
function findNearestForegroundRgb(
  rgba: Uint8ClampedArray,
  mask: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number
): [number, number, number] | null {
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
      if (na >= 0.85) {
        const np = nIdx * 4;
        sumR += (rgba[np] ?? 0) * na;
        sumG += (rgba[np + 1] ?? 0) * na;
        sumB += (rgba[np + 2] ?? 0) * na;
        wSum += na;
      }
    }
  }

  if (wSum <= 0) return null;
  return [sumR / wSum, sumG / wSum, sumB / wSum];
}

function applySelectiveBoundaryGuidedRefine(
  mask: Float32Array,
  guideLuma: Float32Array,
  rgba: Uint8ClampedArray,
  exteriorPalette: ReadonlyArray<[number, number, number]>,
  width: number,
  height: number,
  radius: number,
  eps: number,
  sharpEdges: boolean,
  fineDetailMode = false
): Float32Array {
  const definiteCore = morphExtremaFloat(
    mask,
    width,
    height,
    fineDetailMode || sharpEdges ? 1 : 2,
    "erode"
  );
  const guided = guidedFilterMask(mask, guideLuma, width, height, radius, eps);
  const n = mask.length;
  const out = new Float32Array(n);
  const solidCoreThreshold = fineDetailMode ? 0.74 : 0.88;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const orig = mask[i] ?? 0;
      const core = definiteCore[i] ?? 0;
      const g = guided[i] ?? orig;

      // Strictly lock solid interior foreground to 1.0 (eliminates semi-transparent / faded body)
      if (core >= 0.72 || orig >= solidCoreThreshold) {
        out[i] = 1;
        continue;
      }
      if (orig <= 0.03 && g <= 0.06) {
        out[i] = 0;
        continue;
      }

      let val = fineDetailMode ? orig * 0.75 + g * 0.25 : orig * 0.25 + g * 0.75;
      if (sharpEdges) {
        val = val <= 0.14 ? 0 : val >= 0.84 ? 1 : (val - 0.14) / 0.7;
      } else if (val >= 0.88) {
        val = 1;
      }

      // Suppress weak interior/edge background haze cleanly when pixel closely matches exterior backdrop
      if (val > 0.02 && val < 0.34) {
        const p = i * 4;
        const r = rgba[p] ?? 0;
        const gr = rgba[p + 1] ?? 0;
        const b = rgba[p + 2] ?? 0;
        const bgDist = nearestPaletteRgb(r, gr, b, exteriorPalette).dist;
        const maxHazeBgDist = val < 0.25 ? 64 : 36;
        if (bgDist <= maxHazeBgDist) {
          const nearFg = findNearestForegroundRgb(rgba, mask, width, height, x, y, 4);
          const fgDist = nearFg
            ? redmeanDistance(r, gr, b, nearFg[0], nearFg[1], nearFg[2])
            : Number.POSITIVE_INFINITY;
          if (fgDist > Math.max(bgDist * 1.4, bgDist + 14)) {
            val = 0;
          }
        }
      }

      out[i] = val < 0 ? 0 : val > 1 ? 1 : val;
    }
  }

  return out;
}

/**
 * Performs color-agnostic background un-mixing & edge decontamination ONLY at
 * semi-transparent boundary pixels (0.04 < alpha < 0.90), solving
 * `C_fg = (C_obs - (1 - alpha) * C_bg) / alpha` stabilized by nearby confident
 * foreground pixels so trapped arbitrary background colors vanish without spilling
 * or altering opaque foreground interiors (`alpha >= 0.90`).
 */
function decontaminateEdgeColors(
  rgba: Uint8ClampedArray,
  mask: Float32Array,
  exteriorPalette: ReadonlyArray<[number, number, number]>,
  width: number,
  height: number,
  strength: number,
  backdropType?: UniformBackdropType
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (strength <= 0) return out;

  const isGreenScreen = backdropType === "green-screen";
  const isBlueScreen = backdropType === "blue-screen";

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const a = mask[idx] ?? 0;
      if (a <= 0.04 || a >= 0.9) continue;

      const p = idx * 4;
      const obsR = rgba[p] ?? 0;
      const obsG = rgba[p + 1] ?? 0;
      const obsB = rgba[p + 2] ?? 0;

      // On chroma screens, use luminance-preserving channel spill clamping so bright
      // white/cream pixels never turn dark charcoal from raw RGB subtraction.
      if (isGreenScreen) {
        const limit = Math.max(obsR, obsB) * 1.04 + (obsR + obsB) * 0.03;
        if (obsG > limit) {
          const w = Math.min(0.95, strength * (1.05 - a * 0.5));
          const suppressedG = limit + (obsG - limit) * (1 - w);
          const delta = obsG - suppressedG;
          out[p] = Math.min(255, Math.round(obsR + delta * 0.14));
          out[p + 1] = Math.max(0, Math.round(suppressedG));
          out[p + 2] = Math.min(255, Math.round(obsB + delta * 0.1));
        }
        continue;
      }
      if (isBlueScreen) {
        const limit = Math.max(obsR, obsG) * 1.04 + (obsR + obsG) * 0.03;
        if (obsB > limit) {
          const w = Math.min(0.95, strength * (1.05 - a * 0.5));
          const suppressedB = limit + (obsB - limit) * (1 - w);
          const delta = obsB - suppressedB;
          out[p] = Math.min(255, Math.round(obsR + delta * 0.12));
          out[p + 1] = Math.min(255, Math.round(obsG + delta * 0.12));
          out[p + 2] = Math.max(0, Math.round(suppressedB));
        }
        continue;
      }

      const nearFg =
        findNearestForegroundRgb(rgba, mask, width, height, x, y, 3) ??
        findNearestForegroundRgb(rgba, mask, width, height, x, y, 6);
      if (!nearFg) continue;

      const [fgR, fgG, fgB] = nearFg;
      const bgMatch = nearestPaletteRgb(obsR, obsG, obsB, exteriorPalette);
      const [bgR, bgG, bgB] = bgMatch.rgb;
      const denom = Math.max(0.14, a);
      const invA = 1 - a;

      const unR = Math.max(0, Math.min(255, (obsR - invA * bgR) / denom));
      const unG = Math.max(0, Math.min(255, (obsG - invA * bgG) / denom));
      const unB = Math.max(0, Math.min(255, (obsB - invA * bgB) / denom));

      const unmixPlausibility = redmeanDistance(unR, unG, unB, fgR, fgG, fgB);
      const targetR = unmixPlausibility <= 95 ? unR : fgR;
      const targetG = unmixPlausibility <= 95 ? unG : fgG;
      const targetB = unmixPlausibility <= 95 ? unB : fgB;

      const blend =
        unmixPlausibility <= 95
          ? Math.min(0.95, Math.max(0.35, strength))
          : Math.min(strength, invA * strength);

      out[p] = Math.round(obsR * (1 - blend) + targetR * blend);
      out[p + 1] = Math.round(obsG * (1 - blend) + targetG * blend);
      out[p + 2] = Math.round(obsB * (1 - blend) + targetB * blend);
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
  profile: MatteProfile,
  hasFineDetailSubject = false,
  backdropType?: UniformBackdropType
): RefinedMatteResult {
  const { cleaned, componentCount } = removeSmallForegroundIslands(
    rawMask,
    width,
    height,
    profile === "illustration-sharp" ? 0.42 : 0.35,
    hasFineDetailSubject ? 2 : Math.max(24, Math.floor(width * height * 0.0008))
  );

  const exteriorPalette = extractExteriorBgPalette(
    originalRgba,
    cleaned,
    width,
    height
  );

  const holeCleaned = hasFineDetailSubject
    ? cleaned
    : cleanInteriorPocketsColorAware(
        cleaned,
        originalRgba,
        width,
        height,
        exteriorPalette,
        {
          pocketThreshold: 0.62,
          maxFillHolePixels:
            profile === "product-crisp"
              ? Math.max(64, Math.floor(width * height * 0.005))
              : Math.max(32, Math.floor(width * height * 0.0025)),
        }
      );

  const luma = extractNormalizedLuma(originalRgba, width, height);

  const isSharp =
    hasFineDetailSubject || profile === "illustration-sharp" || profile === "product-crisp";
  const radius = hasFineDetailSubject
    ? 1
    : profile === "portrait-soft"
      ? Math.max(4, Math.min(10, Math.round(Math.max(width, height) / 140)))
      : profile === "illustration-sharp"
        ? 2
        : 4;
  const eps = hasFineDetailSubject || profile !== "portrait-soft" ? 0.0015 : 0.004;

  const refinedMask = applySelectiveBoundaryGuidedRefine(
    holeCleaned,
    luma,
    originalRgba,
    exteriorPalette,
    width,
    height,
    radius,
    eps,
    isSharp,
    hasFineDetailSubject
  );

  const decontamStrength =
    profile === "portrait-soft"
      ? 0.65
      : profile === "chroma-assisted"
        ? 0.72
        : profile === "illustration-sharp"
          ? 0.25
          : 0.5;

  const decontaminatedRgba = decontaminateEdgeColors(
    originalRgba,
    refinedMask,
    exteriorPalette,
    width,
    height,
    decontamStrength,
    backdropType
  );

  return {
    mask: refinedMask,
    decontaminatedRgba,
    componentCount,
  };
}
