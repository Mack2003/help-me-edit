import {
  computeAdaptiveBackdropExclusionMask,
  isConfirmedBackdropColor,
  propagateConnectedObjectShape,
} from "@/lib/background-removal/maskMath";
import type { ImageAnalysisCharacteristics } from "../types/background-removal";

function perceptualDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Redmean perceptual color difference normalized [0..~765]
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Estimates a foreground probability matte [0..1] for uniform backdrops
 * (white studio sweep, black sweep, green/blue screen, solid vector fill)
 * using border flood-fill propagation with gradient barriers so interior
 * pixels matching the backdrop color (e.g., white shirt on white sweep)
 * remain foreground-protected.
 */
export function computeChromaKeyMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  analysis: ImageAnalysisCharacteristics
): Float32Array {
  if (analysis.hasFineDetailSubject) {
    return computeAdaptiveBackdropExclusionMask(rgba, width, height, {
      fineDetailMode: true,
    });
  }

  const n = width * height;
  const [bgR, bgG, bgB] = analysis.dominantBorderRgb;
  const isGreenScreen = analysis.backdropType === "green-screen";
  const isBlueScreen = analysis.backdropType === "blue-screen";

  // Adaptive color distance thresholds from image backdrop uniformity
  const baseHardBgDist =
    isGreenScreen || isBlueScreen
      ? 92
      : analysis.backdropType === "white" || analysis.backdropType === "black"
        ? 44
        : 52;
  const softTransitionWidth = 42;

  const distMap = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = rgba[p] ?? 0;
    const g = rgba[p + 1] ?? 0;
    const b = rgba[p + 2] ?? 0;
    let d = perceptualDistance(r, g, b, bgR, bgG, bgB);
    if (isGreenScreen || isBlueScreen) {
      if (!isConfirmedBackdropColor(r, g, b, bgR, bgG, bgB, analysis.backdropType)) {
        // Protect bright white spill surfaces, mint/pastel paints, teal details & non-screen hues strictly
        d = Math.max(d, baseHardBgDist + softTransitionWidth + 24);
      } else if (
        d <= 96 &&
        ((isGreenScreen && g > r * 1.24 && g > b * 1.24) ||
          (isBlueScreen && b > r * 1.24 && b > g * 1.18))
      ) {
        d *= 0.72;
      }
    }
    distMap[i] = d;
  }

  // Border-connected flood fill guarantees interior white/black highlights aren't punched out
  const visitedBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const maxConnectDist = baseHardBgDist + softTransitionWidth * 0.65;
  const trySeed = (idx: number) => {
    if (!visitedBg[idx] && (distMap[idx] ?? 999) <= maxConnectDist) {
      visitedBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x);
    trySeed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    trySeed(y * width);
    trySeed(y * width + (width - 1));
  }

  while (head < tail) {
    const cur = queue[head++]!;
    const x = cur % width;
    const y = (cur - x) / width;
    if (x > 0) trySeed(cur - 1);
    if (x + 1 < width) trySeed(cur + 1);
    if (y > 0) trySeed(cur - width);
    if (y + 1 < height) trySeed(cur + width);
  }

  // Convert connected backdrop distance into smooth 0..1 foreground matte
  const mask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!visitedBg[i]) {
      mask[i] = 1;
      continue;
    }
    const d = distMap[i] ?? 0;
    if (d <= baseHardBgDist * 0.72) {
      mask[i] = 0;
    } else {
      const t = (d - baseHardBgDist * 0.72) / softTransitionWidth;
      mask[i] = t < 0 ? 0 : t > 1 ? 1 : t;
    }
  }

  return mask;
}

/**
 * Combines neural segmentation confidence with border-protected chroma backdrop info
 * so flat halo remnants along uniform studio edges vanish cleanly while protected
 * white-on-white or dark-on-dark foreground interiors are preserved.
 * When `rgba` is passed, enclosed pockets (`ck === 1`) where neural confidence is already
 * background-leaning (`ai < 0.45`) are NOT inflated back toward foreground.
 */
export function fuseSegmentationWithChroma(
  aiMask: Float32Array,
  chromaMask: Float32Array,
  analysis: ImageAnalysisCharacteristics,
  rgba?: Uint8ClampedArray,
  options: { refineMode?: boolean; refinePass?: number } = {}
): Float32Array {
  const n = aiMask.length;
  const out = new Float32Array(n);
  const refineMode = Boolean(options.refineMode);
  const weight =
    analysis.borderUniformity >= 0.92
      ? refineMode
        ? 0.48
        : 0.35
      : refineMode
        ? 0.3
        : 0.2;
  const [bgR, bgG, bgB] = analysis.dominantBorderRgb;
  const isKeyedScreen =
    analysis.backdropType === "green-screen" || analysis.backdropType === "blue-screen";
  const exteriorZeroCeil = refineMode ? 0.72 : 0.62;
  const pocketSuppressCeil = refineMode ? 0.84 : 0.72;

  for (let i = 0; i < n; i++) {
    const ai = aiMask[i] ?? 0;
    const ck = chromaMask[i] ?? 0;

    if (ck === 0 && isKeyedScreen && rgba && ai < 0.98) {
      const p = i * 4;
      const r = rgba[p] ?? 0;
      const g = rgba[p + 1] ?? 0;
      const b = rgba[p + 2] ?? 0;
      if (
        isConfirmedBackdropColor(r, g, b, bgR, bgG, bgB, analysis.backdropType, 68) &&
        perceptualDistance(r, g, b, bgR, bgG, bgB) <= 78
      ) {
        out[i] = 0;
        continue;
      }
    }

    if (ai >= 0.9 && !(ck === 0 && isKeyedScreen && ai < 0.94)) {
      // Protect confident neural foreground (prevents white-on-white erosion)
      out[i] = ai;
    } else if (ck === 0 && ai < exteriorZeroCeil) {
      // Zero out weak/medium neural bleed onto verified border-connected backdrop
      // so semi-transparent background borders never ring the subject outline
      out[i] = 0;
    } else if (ck === 0) {
      out[i] = Math.max(0, ai * (refineMode ? 0.32 : 0.45));
    } else if (ck > 0 && ck < 0.85 && analysis.backdropType !== "none") {
      // Optical anti-aliased boundary transition: favor exact pixel chroma edge cleanly
      const edgeWeight = Math.max(weight, refineMode ? 0.65 : 0.52);
      out[i] = ai * (1 - edgeWeight) + ck * edgeWeight;
    } else if (ck >= 0.9 && rgba) {
      const p = i * 4;
      const r = rgba[p] ?? 0;
      const g = rgba[p + 1] ?? 0;
      const b = rgba[p + 2] ?? 0;
      const isBgColor = isConfirmedBackdropColor(
        r,
        g,
        b,
        bgR,
        bgG,
        bgB,
        analysis.backdropType,
        refineMode ? 52 : 46
      );
      if (isBgColor && (isKeyedScreen ? ai < pocketSuppressCeil : ai < 0.56)) {
        // Revealed enclosed background pocket matching backdrop color -> clear cleanly to 0
        out[i] = ai < (isKeyedScreen ? 0.68 : 0.44) ? 0 : Math.max(0, ai * 0.2);
      } else if (!isBgColor && isKeyedScreen) {
        const hasScreenGlowDominance =
          analysis.backdropType === "green-screen"
            ? g > Math.max(r, b) * 1.18 && Math.min(r, b) <= g * 0.42
            : b > Math.max(r, g) * 1.18 && Math.min(r, g) <= b * 0.42;
        const dBg = perceptualDistance(r, g, b, bgR, bgG, bgB);
        if (hasScreenGlowDominance && ai < 0.72) {
          // Green/blue screen glow or shadow near object outline -> keep suppressed, never promote
          out[i] = ai * (refineMode ? 0.25 : 0.35);
        } else if (!hasScreenGlowDominance && (ai >= 0.25 || dBg >= 125)) {
          // Non-screen object surface (e.g., white top, mint/teal body panel) -> protect intact
          out[i] = Math.max(ai, ck >= 0.99 ? 0.96 : ck * 0.94);
        } else {
          out[i] = ai * (1 - weight) + ck * 0.2;
        }
      } else if (!isBgColor && ck >= 0.99 && ai < 0.48) {
        const dBg = perceptualDistance(r, g, b, bgR, bgG, bgB);
        out[i] = dBg >= 85 ? Math.max(ai, 0.9) : ai;
      } else {
        out[i] = ai * (1 - weight) + ck * weight;
      }
    } else if (ck >= 0.99 && ai < 0.48) {
      out[i] = isKeyedScreen && ai >= 0.25 ? 0.96 : ai * (1 - weight) + ck * weight;
    } else {
      out[i] = ai * (1 - weight) + ck * weight;
    }
  }

  // Stage 1 shape-first object completion: bridge continuous low-gradient non-screen object
  // regions from confident AI object seeds without promoting disconnected exterior halos
  if (rgba && analysis.backdropType !== "none" && analysis.width > 0 && analysis.height > 0) {
    const visitedExt = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if ((chromaMask[i] ?? 0) <= 0.12) visitedExt[i] = 1;
    }
    return propagateConnectedObjectShape(
      out,
      rgba,
      analysis.width,
      analysis.height,
      analysis.backdropType,
      [bgR, bgG, bgB],
      visitedExt
    );
  }

  return out;
}
