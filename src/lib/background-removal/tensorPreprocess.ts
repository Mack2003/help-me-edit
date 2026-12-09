export interface LetterboxGeometry {
  targetWidth: number;
  targetHeight: number;
  scaledWidth: number;
  scaledHeight: number;
  padX: number;
  padY: number;
}

/**
 * Computes aspect-ratio-preserving geometry inside a square target tensor,
 * respecting divisibility constraints (e.g., 32 for MODNet).
 */
export function computeLetterboxGeometry(
  srcWidth: number,
  srcHeight: number,
  targetSize: number,
  minMultiple = 1
): LetterboxGeometry {
  const safeW = Math.max(1, srcWidth);
  const safeH = Math.max(1, srcHeight);
  const scale = targetSize / Math.max(safeW, safeH);
  const rawW = Math.max(1, Math.round(safeW * scale));
  const rawH = Math.max(1, Math.round(safeH * scale));
  const align = (v: number) =>
    minMultiple > 1
      ? Math.min(targetSize, Math.max(minMultiple, Math.round(v / minMultiple) * minMultiple))
      : Math.min(targetSize, v);

  const scaledWidth = align(rawW);
  const scaledHeight = align(rawH);
  const padX = Math.floor((targetSize - scaledWidth) / 2);
  const padY = Math.floor((targetSize - scaledHeight) / 2);

  return {
    targetWidth: targetSize,
    targetHeight: targetSize,
    scaledWidth,
    scaledHeight,
    padX,
    padY,
  };
}

/**
 * Converts RGBA pixel buffer into a contiguous CHW Float32Array tensor
 * with aspect-preserving letterbox padding using natural border average fill.
 */
const IMAGENET_MEAN: [number, number, number] = [0.485, 0.456, 0.406];
const IMAGENET_STD: [number, number, number] = [0.229, 0.224, 0.225];

export function prepareNormalizedTensorCHW(
  rgba: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  targetSize: number,
  normalization: "zero-to-one" | "minus-one-to-one" | "imagenet",
  minMultiple = 1
): { tensor: Float32Array; geometry: LetterboxGeometry } {
  const geometry = computeLetterboxGeometry(srcWidth, srcHeight, targetSize, minMultiple);
  const planeSize = targetSize * targetSize;
  const tensor = new Float32Array(3 * planeSize);

  let borderR = 0;
  let borderG = 0;
  let borderB = 0;
  let borderSamples = 0;
  const stepX = Math.max(1, Math.floor(srcWidth / 32));
  for (let x = 0; x < srcWidth; x += stepX) {
    const top = x * 4;
    const bot = ((srcHeight - 1) * srcWidth + x) * 4;
    borderR += (rgba[top] ?? 0) + (rgba[bot] ?? 0);
    borderG += (rgba[top + 1] ?? 0) + (rgba[bot + 1] ?? 0);
    borderB += (rgba[top + 2] ?? 0) + (rgba[bot + 2] ?? 0);
    borderSamples += 2;
  }
  const padR = borderSamples > 0 ? borderR / borderSamples / 255 : 0.5;
  const padG = borderSamples > 0 ? borderG / borderSamples / 255 : 0.5;
  const padB = borderSamples > 0 ? borderB / borderSamples / 255 : 0.5;

  const norm = (v: number, ch: 0 | 1 | 2): number => {
    if (normalization === "minus-one-to-one") return (v - 0.5) * 2;
    if (normalization === "imagenet") return (v - IMAGENET_MEAN[ch]) / IMAGENET_STD[ch];
    return v;
  };

  tensor.fill(norm(padR, 0), 0, planeSize);
  tensor.fill(norm(padG, 1), planeSize, planeSize * 2);
  tensor.fill(norm(padB, 2), planeSize * 2, planeSize * 3);

  const { scaledWidth, scaledHeight, padX, padY } = geometry;
  const scaleX = srcWidth / scaledWidth;
  const scaleY = srcHeight / scaledHeight;

  for (let dy = 0; dy < scaledHeight; dy++) {
    const syFloat = Math.min(srcHeight - 1, Math.max(0, (dy + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(syFloat);
    const y1 = Math.min(srcHeight - 1, y0 + 1);
    const wy = syFloat - y0;
    const wy0 = 1 - wy;

    const dstRowOffset = (dy + padY) * targetSize + padX;
    const row0 = y0 * srcWidth;
    const row1 = y1 * srcWidth;

    for (let dx = 0; dx < scaledWidth; dx++) {
      const sxFloat = Math.min(srcWidth - 1, Math.max(0, (dx + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sxFloat);
      const x1 = Math.min(srcWidth - 1, x0 + 1);
      const wx = sxFloat - x0;
      const wx0 = 1 - wx;

      const i00 = (row0 + x0) * 4;
      const i10 = (row0 + x1) * 4;
      const i01 = (row1 + x0) * 4;
      const i11 = (row1 + x1) * 4;

      const r =
        ((rgba[i00] ?? 0) * wx0 * wy0 +
          (rgba[i10] ?? 0) * wx * wy0 +
          (rgba[i01] ?? 0) * wx0 * wy +
          (rgba[i11] ?? 0) * wx * wy) /
        255;
      const g =
        ((rgba[i00 + 1] ?? 0) * wx0 * wy0 +
          (rgba[i10 + 1] ?? 0) * wx * wy0 +
          (rgba[i01 + 1] ?? 0) * wx0 * wy +
          (rgba[i11 + 1] ?? 0) * wx * wy) /
        255;
      const b =
        ((rgba[i00 + 2] ?? 0) * wx0 * wy0 +
          (rgba[i10 + 2] ?? 0) * wx * wy0 +
          (rgba[i01 + 2] ?? 0) * wx0 * wy +
          (rgba[i11 + 2] ?? 0) * wx * wy) /
        255;

      const idx = dstRowOffset + dx;
      tensor[idx] = norm(r, 0);
      tensor[planeSize + idx] = norm(g, 1);
      tensor[planeSize * 2 + idx] = norm(b, 2);
    }
  }

  return { tensor, geometry };
}

/**
 * Unpads a letterboxed model mask back to original dimensions via bilinear interpolation.
 */
export function unpadAndResizeMask(
  rawMask: Float32Array,
  maskWidth: number,
  maskHeight: number,
  geometry: LetterboxGeometry,
  dstWidth: number,
  dstHeight: number
): Float32Array {
  const out = new Float32Array(dstWidth * dstHeight);
  const { scaledWidth, scaledHeight, padX, padY } = geometry;
  const maxX = Math.max(0, maskWidth - 1);
  const maxY = Math.max(0, maskHeight - 1);

  for (let y = 0; y < dstHeight; y++) {
    const sy = Math.min(
      maxY,
      Math.max(0, padY + ((y + 0.5) / dstHeight) * scaledHeight - 0.5)
    );
    const y0 = Math.floor(sy);
    const y1 = Math.min(maxY, y0 + 1);
    const wy = sy - y0;
    const wy0 = 1 - wy;

    const srcRow0 = y0 * maskWidth;
    const srcRow1 = y1 * maskWidth;
    const dstRow = y * dstWidth;

    for (let x = 0; x < dstWidth; x++) {
      const sx = Math.min(
        maxX,
        Math.max(0, padX + ((x + 0.5) / dstWidth) * scaledWidth - 0.5)
      );
      const x0 = Math.floor(sx);
      const x1 = Math.min(maxX, x0 + 1);
      const wx = sx - x0;
      const wx0 = 1 - wx;

      const v =
        (rawMask[srcRow0 + x0] ?? 0) * wx0 * wy0 +
        (rawMask[srcRow0 + x1] ?? 0) * wx * wy0 +
        (rawMask[srcRow1 + x0] ?? 0) * wx0 * wy +
        (rawMask[srcRow1 + x1] ?? 0) * wx * wy;

      out[dstRow + x] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }

  return out;
}
