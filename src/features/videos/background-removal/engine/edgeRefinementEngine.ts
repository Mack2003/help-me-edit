import {
  boxBlurFloat,
  fillSmallInteriorHoles,
  removeSmallForegroundIslands,
} from "@/lib/background-removal/maskMath";

export interface EdgeRefinementOptions {
  featherStrength: number; // 0..100 (mapped strictly to conservative 0..2px)
  prevEdgeAlpha: Float32Array | null;
  prevLuma: Float32Array | null;
  currLuma: Float32Array;
  prevRgba?: Uint8ClampedArray | null;
  currRgba?: Uint8ClampedArray | null;
}

/**
 * Removes background speckles, seals small interior holes, applies conservative
 * edge-only anti-aliasing without blurring foreground interiors, and stabilizes
 * stationary edge shimmer across frames while immediately disabling temporal
 * persistence on any moving or color-changing pixels (zero trailing ghosts).
 */
export function refineAndStabilizeEdges(
  alpha: Float32Array,
  trimapCore: Float32Array,
  width: number,
  height: number,
  opts: EdgeRefinementOptions
): Float32Array {
  // 1. Clean isolated speckles & unintended pinholes
  const { cleaned } = removeSmallForegroundIslands(alpha, width, height, 0.4);
  const sealed = fillSmallInteriorHoles(
    cleaned,
    width,
    height,
    0.5,
    Math.max(48, Math.floor(width * height * 0.004))
  );

  // 2. Conservative feathering ONLY on boundary transition band (never blur interior core!)
  const featherRadius =
    opts.featherStrength >= 65 ? 2 : opts.featherStrength >= 25 ? 1 : 0;
  let refined = sealed;
  if (featherRadius > 0) {
    const blurred = boxBlurFloat(sealed, width, height, featherRadius);
    const next = new Float32Array(sealed.length);
    for (let i = 0; i < sealed.length; i++) {
      if ((trimapCore[i] ?? 0) >= 0.94) {
        next[i] = 1;
      } else {
        const s = sealed[i] ?? 0;
        const b = blurred[i] ?? s;
        next[i] = s > 0.04 && s < 0.96 ? s * 0.55 + b * 0.45 : s > 0.96 ? s : b * 0.65 + s * 0.35;
      }
    }
    refined = next;
  }

  // 3. Stationary-only shimmer smoothing: NEVER blend across large alpha transitions or RGB motion!
  if (opts.prevEdgeAlpha && opts.prevLuma && opts.prevEdgeAlpha.length === refined.length) {
    const stabilized = new Float32Array(refined.length);
    const hasRgb =
      Boolean(opts.prevRgba) &&
      Boolean(opts.currRgba) &&
      opts.prevRgba!.length === refined.length * 4 &&
      opts.currRgba!.length === refined.length * 4;

    for (let i = 0; i < refined.length; i++) {
      const curr = refined[i] ?? 0;
      const prev = opts.prevEdgeAlpha[i] ?? curr;

      // Never smear vacated foreground onto current background (prev=1, curr=0) or vice versa!
      if (
        (trimapCore[i] ?? 0) >= 0.96 ||
        (curr <= 0.02 && prev <= 0.02) ||
        Math.abs(curr - prev) > 0.24
      ) {
        stabilized[i] = curr;
        continue;
      }

      const lumaDiff = Math.abs((opts.currLuma[i] ?? 0) - (opts.prevLuma[i] ?? 0));
      let rgbDiff = lumaDiff;
      if (hasRgb) {
        const p = i * 4;
        rgbDiff =
          Math.max(
            Math.abs((opts.currRgba![p] ?? 0) - (opts.prevRgba![p] ?? 0)),
            Math.abs((opts.currRgba![p + 1] ?? 0) - (opts.prevRgba![p + 1] ?? 0)),
            Math.abs((opts.currRgba![p + 2] ?? 0) - (opts.prevRgba![p + 2] ?? 0))
          ) / 255;
      }

      // Only dampen stationary sub-pixel shimmer where pixel RGB barely changed
      const temporalWeight = rgbDiff < 0.03 ? 0.32 : 0;
      stabilized[i] = curr * (1 - temporalWeight) + prev * temporalWeight;
    }
    return stabilized;
  }

  return refined;
}
