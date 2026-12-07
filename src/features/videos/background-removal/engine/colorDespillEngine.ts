import type { VideoBgKind } from "../types/videoBg";

/**
 * Removes reflected green or blue screen spill strictly along the translucent
 * perimeter band and immediate 3px outer boundary rim of the foreground, while
 * preserving natural green/blue object interiors (e.g., green leaves on an apple)
 * 100% untouched.
 */
export function applyBoundaryColorDespill(
  rgba: Uint8ClampedArray,
  alpha: Float32Array,
  trimapCore: Float32Array,
  width: number,
  height: number,
  bgType: VideoBgKind,
  spillStrength: number // 0..100
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  if (spillStrength <= 0 || (bgType !== "green-screen" && bgType !== "blue-screen")) {
    return out;
  }

  const strength = Math.max(0, Math.min(1, spillStrength / 100));
  const isGreen = bgType === "green-screen";
  const n = width * height;

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const a = alpha[i] ?? 0;
    const core = trimapCore[i] ?? 0;

    // Never despill opaque foreground interiors or fully transparent background
    if (a <= 0.02 || core >= 0.96) continue;

    const r = rgba[p] ?? 0;
    const g = rgba[p + 1] ?? 0;
    const b = rgba[p + 2] ?? 0;

    // Boundary weight increases near translucent rim (alpha < 0.96) and outside core
    const rimWeight = Math.min(1, (1 - core * 0.85) * strength);

    if (isGreen) {
      const limit = Math.max(r, b) * 1.04 + (r + b) * 0.04;
      if (g > limit) {
        const suppressedG = limit + (g - limit) * (1 - rimWeight);
        // Slightly boost R/B minimally to preserve perceived boundary luminance
        const delta = g - suppressedG;
        out[p] = Math.min(255, Math.round(r + delta * 0.14));
        out[p + 1] = Math.max(0, Math.round(suppressedG));
        out[p + 2] = Math.min(255, Math.round(b + delta * 0.1));
      }
    } else {
      const limit = Math.max(r, g) * 1.04 + (r + g) * 0.04;
      if (b > limit) {
        const suppressedB = limit + (b - limit) * (1 - rimWeight);
        const delta = b - suppressedB;
        out[p] = Math.min(255, Math.round(r + delta * 0.12));
        out[p + 1] = Math.min(255, Math.round(g + delta * 0.12));
        out[p + 2] = Math.max(0, Math.round(suppressedB));
      }
    }
  }

  return out;
}
