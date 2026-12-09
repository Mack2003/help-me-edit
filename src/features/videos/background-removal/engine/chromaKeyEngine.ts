import { isConfirmedBackdropColor } from "@/lib/background-removal/maskMath";
import type { ChromaKeyTargetColor } from "../types/videoBg";

export interface ChromaKeyParams {
  targetColorMode: ChromaKeyTargetColor;
  detectedBgRgb: [number, number, number];
  customHex: string;
  tolerance: number; // 0..100
  softness: number; // 0..100
  lightingVariation: number; // 0..1
  fineDetailMode?: boolean;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [24, 184, 50];
}

function rgbToYCbCr(r: number, g: number, b: number): [number, number, number] {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return [y, cb, cr];
}

/**
 * Applies lighting-tolerant YCbCr chroma keying strictly OUTSIDE protected
 * foreground ownership regions.
 *
 * CRITICAL INVARIANT: Any pixel where `foregroundOwnership[i] >= 0.72` belongs
 * to the foreground object core and MUST retain alpha = 1.0 even if its RGB
 * color closely matches the green/blue/custom screen (e.g., green leaves on
 * an apple shot against a green screen).
 */
export function applyOwnershipProtectedChromaKey(
  rgba: Uint8ClampedArray,
  foregroundOwnership: Float32Array,
  width: number,
  height: number,
  params: ChromaKeyParams
): Float32Array {
  const n = width * height;
  const out = new Float32Array(n);

  const keyRgb: [number, number, number] =
    params.targetColorMode === "green"
      ? [24, 184, 50]
      : params.targetColorMode === "blue"
        ? [28, 72, 212]
        : params.targetColorMode === "custom"
          ? hexToRgb(params.customHex)
          : params.detectedBgRgb;

  const [keyY, keyCb, keyCr] = rgbToYCbCr(keyRgb[0], keyRgb[1], keyRgb[2]);

  // Expand tolerance adaptively when shadows/lighting gradients exist on backdrop
  const lightingPad = params.lightingVariation * 14;
  const tolDist = 14 + (params.tolerance / 100) * 58 + lightingPad;
  const softSpan = Math.max(4, (params.softness / 100) * 34);

  // Down-weight Y on chromatic screens so uneven green/blue shadows key cleanly,
  // while keeping full luma weight on neutral/paper/black-or-white backdrops so
  // dark ink or neutral tones on white paper NEVER erase!
  const bgChromaMag = Math.hypot(keyCb - 128, keyCr - 128);
  const lumaWeight = bgChromaMag >= 18 ? 0.14 : 0.95;
  const inferredKind =
    params.targetColorMode === "green"
      ? "green-screen"
      : params.targetColorMode === "blue"
        ? "blue-screen"
        : keyRgb[1] > 60 && keyRgb[1] > Math.max(keyRgb[0], keyRgb[2]) * 1.22
          ? "green-screen"
          : keyRgb[2] > 60 && keyRgb[2] > keyRgb[0] * 1.22 && keyRgb[2] > keyRgb[1] * 1.12
            ? "blue-screen"
            : "solid";

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const owner = foregroundOwnership[i] ?? 0;

    // 1. Definite protected foreground core: never delete pixels inside the object!
    if (owner >= 0.72) {
      out[i] = 1;
      continue;
    }

    const r = rgba[p] ?? 0;
    const g = rgba[p + 1] ?? 0;
    const b = rgba[p + 2] ?? 0;

    // Protect bright white/neutral spill-tinted surfaces and non-screen colors on green/blue screens
    if (
      (inferredKind === "green-screen" || inferredKind === "blue-screen") &&
      !isConfirmedBackdropColor(r, g, b, keyRgb[0], keyRgb[1], keyRgb[2], inferredKind)
    ) {
      out[i] = 1;
      continue;
    }

    const [y, cb, cr] = rgbToYCbCr(r, g, b);

    const dCb = cb - keyCb;
    const dCr = cr - keyCr;
    const dY = (y - keyY) * lumaWeight;
    const dist = Math.sqrt(dCb * dCb + dCr * dCr + dY * dY);

    let chromaAlpha: number;
    if (dist <= tolDist) {
      chromaAlpha = 0;
    } else if (dist >= tolDist + softSpan) {
      chromaAlpha = 1;
    } else {
      chromaAlpha = (dist - tolDist) / softSpan;
    }

    if (params.fineDetailMode && chromaAlpha >= 0.78) {
      chromaAlpha = 1;
    }

    // 2. Boundary transition zone (0.38 <= owner < 0.72): protect likely foreground tendrils
    // against aggressive background erasure while allowing edge cleanup
    if (owner >= 0.38) {
      out[i] = Math.max(owner, chromaAlpha);
    } else {
      out[i] = chromaAlpha;
    }
  }

  return out;
}
