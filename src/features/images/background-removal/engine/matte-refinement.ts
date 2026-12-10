import type { MatteProfile, UniformBackdropType } from "../types/background-removal";
import {
  cleanInteriorPocketsColorAware,
  computeOpticalForegroundFraction,
  extractExteriorBgPalette,
  extractNormalizedLuma,
  guidedFilterMask,
  isConfirmedBackdropColor,
  morphExtremaFloat,
  nearestPaletteRgb,
  peelExteriorScreenHalo,
  redmeanDistance,
  removeSmallForegroundIslands,
} from "../utils/mask-processing";

export interface RefinedMatteResult {
  mask: Float32Array;
  decontaminatedRgba: Uint8ClampedArray;
  componentCount: number;
}

export interface RefineAlphaMatteOptions {
  refineMode?: boolean;
  refinePass?: number;
  overrideExteriorPalette?: ReadonlyArray<[number, number, number]>;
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
  fineDetailMode = false,
  options: {
    refineMode?: boolean;
    backdropType?: UniformBackdropType;
    isPortraitSoft?: boolean;
    chokeEdges?: boolean;
  } = {}
): Float32Array {
  const refineMode = Boolean(options.refineMode);
  const backdropType = options.backdropType ?? "solid";
  const isKeyedScreen =
    backdropType === "green-screen" || backdropType === "blue-screen";
  const chokeEdges = Boolean(options.chokeEdges || sharpEdges || refineMode || isKeyedScreen);
  const domBg = exteriorPalette[0] ?? [255, 255, 255];

  const definiteCore = morphExtremaFloat(
    mask,
    width,
    height,
    fineDetailMode || sharpEdges || refineMode ? 1 : 2,
    "erode"
  );
  const guided = guidedFilterMask(mask, guideLuma, width, height, radius, eps);
  const n = mask.length;
  const out = new Float32Array(n);
  const solidCoreThreshold = fineDetailMode ? 0.74 : 0.88;
  const upperFringeGate = refineMode
    ? 0.78
    : options.isPortraitSoft
      ? 0.56
      : 0.68;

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

      let val = fineDetailMode
        ? orig * 0.75 + g * 0.25
        : refineMode
          ? orig * 0.45 + g * 0.55
          : orig * 0.25 + g * 0.75;

      if (chokeEdges) {
        const lowCut = refineMode ? 0.18 : 0.14;
        const highCut = refineMode ? 0.85 : 0.84;
        val = val <= lowCut ? 0 : val >= highCut ? 1 : (val - lowCut) / (highCut - lowCut);
      } else if (val >= 0.88) {
        val = 1;
      }

      // Color-aware optical boundary fringe cleanup across semi-transparent transition pixels
      if (val > 0.01 && val < upperFringeGate && !fineDetailMode) {
        const p = i * 4;
        const r = rgba[p] ?? 0;
        const gr = rgba[p + 1] ?? 0;
        const b = rgba[p + 2] ?? 0;

        if (
          isKeyedScreen &&
          isConfirmedBackdropColor(r, gr, b, domBg[0], domBg[1], domBg[2], backdropType, 54) &&
          val < (refineMode ? 0.74 : 0.62)
        ) {
          val = 0;
        } else {
          const bgMatch = nearestPaletteRgb(r, gr, b, exteriorPalette);
          const bgDist = bgMatch.dist;
          const nearFg = findNearestForegroundRgb(
            rgba,
            mask,
            width,
            height,
            x,
            y,
            refineMode ? 5 : 4
          );
          const fgDist = nearFg
            ? redmeanDistance(r, gr, b, nearFg[0], nearFg[1], nearFg[2])
            : Number.POSITIVE_INFINITY;

          const maxHazeBgDist = val < 0.28 ? (refineMode ? 76 : 66) : refineMode ? 56 : 44;
          if (bgDist <= maxHazeBgDist && fgDist > Math.max(bgDist * 1.32, bgDist + 12)) {
            val = 0;
          } else if (nearFg) {
            const tOpt = computeOpticalForegroundFraction(r, gr, b, bgMatch.rgb, nearFg);
            if (tOpt !== null) {
              if (tOpt <= (refineMode ? 0.14 : 0.09) && bgDist < fgDist) {
                val = 0;
              } else if (val > tOpt + 0.12 && bgDist <= 88) {
                val = val * 0.4 + tOpt * 0.6;
              }
            }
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
      if (isGreenScreen || isBlueScreen) {
        let nextR = obsR;
        let nextG = obsG;
        let nextB = obsB;
        if (isGreenScreen) {
          const limit = Math.max(obsR, obsB) * 1.03 + (obsR + obsB) * 0.02;
          if (obsG > limit) {
            const w = Math.min(0.98, strength * (1.12 - a * 0.45));
            const suppressedG = limit + (obsG - limit) * (1 - w);
            const delta = obsG - suppressedG;
            nextR = Math.min(255, Math.round(obsR + delta * 0.14));
            nextG = Math.max(0, Math.round(suppressedG));
            nextB = Math.min(255, Math.round(obsB + delta * 0.1));
          }
        } else {
          const limit = Math.max(obsR, obsG) * 1.03 + (obsR + obsG) * 0.02;
          if (obsB > limit) {
            const w = Math.min(0.98, strength * (1.12 - a * 0.45));
            const suppressedB = limit + (obsB - limit) * (1 - w);
            const delta = obsB - suppressedB;
            nextR = Math.min(255, Math.round(obsR + delta * 0.12));
            nextG = Math.min(255, Math.round(obsG + delta * 0.12));
            nextB = Math.max(0, Math.round(suppressedB));
          }
        }
        if (a < 0.65) {
          const nearFg =
            findNearestForegroundRgb(rgba, mask, width, height, x, y, 3) ??
            findNearestForegroundRgb(rgba, mask, width, height, x, y, 5);
          if (nearFg) {
            const edgeBlend = Math.min(0.75, Math.max(0, (0.65 - a) * strength));
            nextR = Math.round(nextR * (1 - edgeBlend) + nearFg[0] * edgeBlend);
            nextG = Math.round(nextG * (1 - edgeBlend) + nearFg[1] * edgeBlend);
            nextB = Math.round(nextB * (1 - edgeBlend) + nearFg[2] * edgeBlend);
          }
        }
        out[p] = nextR;
        out[p + 1] = nextG;
        out[p + 2] = nextB;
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
  backdropType?: UniformBackdropType,
  refineOptions: RefineAlphaMatteOptions = {}
): RefinedMatteResult {
  const refineMode = Boolean(refineOptions.refineMode);
  const refinePass = Math.max(1, refineOptions.refinePass ?? 1);
  const { cleaned, componentCount } = removeSmallForegroundIslands(
    rawMask,
    width,
    height,
    profile === "illustration-sharp" ? 0.42 : 0.35,
    hasFineDetailSubject ? 2 : Math.max(24, Math.floor(width * height * 0.0008))
  );

  const exteriorPalette =
    refineOptions.overrideExteriorPalette && refineOptions.overrideExteriorPalette.length > 0
      ? refineOptions.overrideExteriorPalette
      : extractExteriorBgPalette(originalRgba, cleaned, width, height);

  const holeCleaned = hasFineDetailSubject
    ? cleaned
    : cleanInteriorPocketsColorAware(
        cleaned,
        originalRgba,
        width,
        height,
        exteriorPalette,
        {
          pocketThreshold: refineMode ? Math.min(0.86, 0.74 + (refinePass - 1) * 0.05) : 0.68,
          maxFillHolePixels:
            profile === "product-crisp"
              ? Math.max(64, Math.floor(width * height * 0.005))
              : Math.max(32, Math.floor(width * height * 0.0025)),
          backdropType: backdropType ?? "solid",
          dominantBgRgb: exteriorPalette[0],
          aggressive: refineMode,
        }
      );

  // Strip exterior-connected screen glow/shadow collars right up to crisp object outlines
  const haloPeeled = hasFineDetailSubject
    ? holeCleaned
    : peelExteriorScreenHalo(
        holeCleaned,
        originalRgba,
        width,
        height,
        exteriorPalette,
        backdropType ?? "solid",
        { maxDepth: refineMode ? 24 : 18, refineMode }
      );

  const luma = extractNormalizedLuma(originalRgba, width, height);

  const isSharp =
    hasFineDetailSubject || profile === "illustration-sharp" || profile === "product-crisp";
  const radius = hasFineDetailSubject
    ? 1
    : refineMode
      ? 2
      : profile === "portrait-soft"
        ? Math.max(4, Math.min(10, Math.round(Math.max(width, height) / 140)))
        : profile === "illustration-sharp"
          ? 2
          : 4;
  const eps = hasFineDetailSubject || profile !== "portrait-soft" || refineMode ? 0.0015 : 0.004;

  const refinedMask = applySelectiveBoundaryGuidedRefine(
    haloPeeled,
    luma,
    originalRgba,
    exteriorPalette,
    width,
    height,
    radius,
    eps,
    isSharp,
    hasFineDetailSubject,
    {
      refineMode,
      backdropType,
      isPortraitSoft: profile === "portrait-soft",
      chokeEdges:
        profile === "chroma-assisted" ||
        profile === "product-crisp" ||
        profile === "general-balanced" ||
        refineMode,
    }
  );

  const baseDecontam =
    profile === "portrait-soft"
      ? 0.65
      : profile === "chroma-assisted"
        ? 0.78
        : profile === "illustration-sharp"
          ? 0.28
          : 0.6;
  const decontamStrength = refineMode
    ? Math.min(0.96, baseDecontam + 0.2)
    : baseDecontam;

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
