import {
  boxBlurFloat,
  cleanInteriorPocketsColorAware,
  extractExteriorBgPalette,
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
  preserveFineDetails?: boolean;
}

/**
 * Removes background speckles, cleans enclosed background pockets color-awarely
 * (keeping letter loops `O`/`A`/`e` transparent while filling foreground pinholes
 * to solid 1.0), applies conservative edge-only anti-aliasing without diluting
 * foreground interiors, and stabilizes stationary edge shimmer across frames.
 */
export function refineAndStabilizeEdges(
  alpha: Float32Array,
  trimapCore: Float32Array,
  width: number,
  height: number,
  opts: EdgeRefinementOptions
): Float32Array {
  const fineDetail = Boolean(opts.preserveFineDetails);

  // 1. Clean isolated speckles (only 1-2px flecks in fine-detail/text mode so i/j dots & punctuation survive!)
  const minIslandPx = fineDetail ? 2 : Math.max(24, Math.floor(width * height * 0.0008));
  const { cleaned } = removeSmallForegroundIslands(alpha, width, height, 0.4, minIslandPx);

  // 2. Interior hole handling:
  //    - In fine-detail/text mode, NEVER fill enclosed letter counters (O, A, e, B, 8, 0).
  //    - When currRgba is present, punch confirmed enclosed background pockets to 0 and
  //      only fill same-color foreground pinholes to solid 1.0.
  let sealed: Float32Array;
  if (fineDetail) {
    sealed = cleaned;
  } else if (opts.currRgba && opts.currRgba.length === width * height * 4) {
    const exteriorPalette = extractExteriorBgPalette(opts.currRgba, cleaned, width, height, 6);
    sealed = cleanInteriorPocketsColorAware(cleaned, opts.currRgba, width, height, exteriorPalette, {
      pocketThreshold: 0.62,
      maxFillHolePixels: Math.max(32, Math.floor(width * height * 0.003)),
    });
  } else {
    sealed = fillSmallInteriorHoles(
      cleaned,
      width,
      height,
      0.5,
      Math.max(48, Math.floor(width * height * 0.004))
    );
  }

  // 3. Conservative feathering ONLY on narrow edge band (NEVER blur or dilute opaque body core!)
  const featherRadius = fineDetail
    ? 0
    : opts.featherStrength >= 65
      ? 2
      : opts.featherStrength >= 25
        ? 1
        : 0;
  let refined = sealed;
  if (featherRadius > 0) {
    const blurred = boxBlurFloat(sealed, width, height, featherRadius);
    const next = new Float32Array(sealed.length);
    for (let i = 0; i < sealed.length; i++) {
      const s = sealed[i] ?? 0;
      if ((trimapCore[i] ?? 0) >= 0.72 || s >= 0.88) {
        next[i] = 1;
      } else if (s <= 0.02) {
        next[i] = 0;
      } else {
        const b = blurred[i] ?? s;
        next[i] = s > 0.04 ? s * 0.62 + b * 0.38 : b * 0.65 + s * 0.35;
      }
    }
    refined = next;
  }

  // 4. Stationary-only shimmer smoothing: NEVER blend across large alpha transitions or RGB motion!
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

      // Never smear solid foreground core (1.0) or vacated background (prev=1, curr=0)
      if (
        (trimapCore[i] ?? 0) >= 0.72 ||
        curr >= 0.96 ||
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
