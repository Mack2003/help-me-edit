export function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [255, 255, 255];
}

/**
 * Composites Original (plus edge-decontaminated) RGB with a continuous [0..1]
 * alpha mask into standard RGBA pixel bytes (`Final RGBA = Original RGB + Refined Alpha`),
 * optionally flattening onto a solid hex backdrop.
 */
export function compositeRgbaWithMask(
  rgbSource: Uint8ClampedArray,
  mask: Float32Array | Uint8Array,
  width: number,
  height: number,
  solidBackgroundHex?: string
): { rgba: Uint8ClampedArray; alphaUint8: Uint8Array } {
  const n = width * height;
  const rgba = new Uint8ClampedArray(n * 4);
  const alphaUint8 = new Uint8Array(n);
  const isFloat = mask instanceof Float32Array;
  const solidRgb = solidBackgroundHex ? parseHexRgb(solidBackgroundHex) : null;

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const rawVal = mask[i] ?? 0;
    const aByte = isFloat
      ? Math.max(0, Math.min(255, Math.round(rawVal * 255)))
      : Math.max(0, Math.min(255, rawVal));
    alphaUint8[i] = aByte;

    const r = rgbSource[p] ?? 0;
    const g = rgbSource[p + 1] ?? 0;
    const b = rgbSource[p + 2] ?? 0;

    if (solidRgb) {
      const alpha = aByte / 255;
      rgba[p] = Math.round(r * alpha + solidRgb[0] * (1 - alpha));
      rgba[p + 1] = Math.round(g * alpha + solidRgb[1] * (1 - alpha));
      rgba[p + 2] = Math.round(b * alpha + solidRgb[2] * (1 - alpha));
      rgba[p + 3] = 255;
    } else if (aByte === 0) {
      // Zero RGB when fully transparent for better lossless/WebP entropy compression
      rgba[p] = 0;
      rgba[p + 1] = 0;
      rgba[p + 2] = 0;
      rgba[p + 3] = 0;
    } else {
      rgba[p] = r;
      rgba[p + 1] = g;
      rgba[p + 2] = b;
      rgba[p + 3] = aByte;
    }
  }

  return { rgba, alphaUint8 };
}
