/**
 * Separable O(N) 2D box filter over Float32Array buffers using sliding sums.
 */
export function boxBlurFloat(
  src: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  if (radius <= 0) return new Float32Array(src);
  const temp = new Float32Array(width * height);
  const dst = new Float32Array(width * height);
  const invDiam = 1 / (2 * radius + 1);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = (radius + 1) * (src[row] ?? 0);
    for (let x = 1; x <= radius; x++) {
      sum += src[row + Math.min(width - 1, x)] ?? 0;
    }
    for (let x = 0; x < width; x++) {
      temp[row + x] = sum * invDiam;
      const addIdx = row + Math.min(width - 1, x + radius + 1);
      const subIdx = row + Math.max(0, x - radius);
      sum += (src[addIdx] ?? 0) - (src[subIdx] ?? 0);
    }
  }

  for (let x = 0; x < width; x++) {
    let sum = (radius + 1) * (temp[x] ?? 0);
    for (let y = 1; y <= radius; y++) {
      sum += temp[Math.min(height - 1, y) * width + x] ?? 0;
    }
    for (let y = 0; y < height; y++) {
      dst[y * width + x] = sum * invDiam;
      const addY = Math.min(height - 1, y + radius + 1);
      const subY = Math.max(0, y - radius);
      sum += (temp[addY * width + x] ?? 0) - (temp[subY * width + x] ?? 0);
    }
  }

  return dst;
}

/**
 * Separable O(N) morphological dilation (max filter) or erosion (min filter)
 * for expanding foreground protection bands or narrowing definite cores.
 */
export function morphExtremaFloat(
  src: Float32Array,
  width: number,
  height: number,
  radius: number,
  mode: "dilate" | "erode"
): Float32Array {
  if (radius <= 0) return new Float32Array(src);
  const temp = new Float32Array(width * height);
  const dst = new Float32Array(width * height);
  const isMax = mode === "dilate";

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let best = isMax ? 0 : 1;
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      for (let kx = x0; kx <= x1; kx++) {
        const v = src[row + kx] ?? 0;
        if (isMax ? v > best : v < best) best = v;
      }
      temp[row + x] = best;
    }
  }

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      let best = isMax ? 0 : 1;
      for (let ky = y0; ky <= y1; ky++) {
        const v = temp[ky * width + x] ?? 0;
        if (isMax ? v > best : v < best) best = v;
      }
      dst[y * width + x] = best;
    }
  }

  return dst;
}

/**
 * Edge-preserving Fast Guided Filter using original image luminance as guidance.
 */
export function guidedFilterMask(
  mask: Float32Array,
  guideLuma: Float32Array,
  width: number,
  height: number,
  radius: number,
  eps: number
): Float32Array {
  const n = width * height;
  const meanI = boxBlurFloat(guideLuma, width, height, radius);
  const meanP = boxBlurFloat(mask, width, height, radius);

  const ii = new Float32Array(n);
  const ip = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const g = guideLuma[i] ?? 0;
    ii[i] = g * g;
    ip[i] = g * (mask[i] ?? 0);
  }

  const corrII = boxBlurFloat(ii, width, height, radius);
  const corrIP = boxBlurFloat(ip, width, height, radius);

  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const mI = meanI[i] ?? 0;
    const mP = meanP[i] ?? 0;
    const varI = Math.max(0, (corrII[i] ?? 0) - mI * mI);
    const covIP = (corrIP[i] ?? 0) - mI * mP;
    const aVal = covIP / (varI + eps);
    a[i] = aVal;
    b[i] = mP - aVal * mI;
  }

  const meanA = boxBlurFloat(a, width, height, radius);
  const meanB = boxBlurFloat(b, width, height, radius);

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const q = (meanA[i] ?? 0) * (guideLuma[i] ?? 0) + (meanB[i] ?? 0);
    out[i] = q < 0 ? 0 : q > 1 ? 1 : q;
  }
  return out;
}

/**
 * Extracts normalized [0..1] perceptual luma from RGBA pixels.
 */
export function extractNormalizedLuma(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const n = width * height;
  const luma = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    luma[i] =
      (0.299 * (rgba[p] ?? 0) + 0.587 * (rgba[p + 1] ?? 0) + 0.114 * (rgba[p + 2] ?? 0)) / 255;
  }
  return luma;
}

export interface LabeledMaskResult {
  labels: Int32Array;
  componentSizes: number[];
  componentCount: number;
}

/**
 * Computes 4-connected foreground components cleanly using pre-allocated buffers.
 */
export function labelForegroundComponents(
  mask: Float32Array,
  width: number,
  height: number,
  threshold = 0.35
): LabeledMaskResult {
  const n = width * height;
  const visited = new Uint8Array(n);
  const labels = new Int32Array(n);
  const queue = new Int32Array(n);
  const componentSizes: number[] = [0];
  let currentLabel = 0;

  for (let i = 0; i < n; i++) {
    if (visited[i] || (mask[i] ?? 0) < threshold) continue;
    currentLabel++;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    labels[i] = currentLabel;
    let count = 0;

    while (head < tail) {
      const cur = queue[head++]!;
      count++;
      const x = cur % width;
      const y = (cur - x) / width;

      if (x > 0 && !visited[cur - 1] && (mask[cur - 1] ?? 0) >= threshold) {
        visited[cur - 1] = 1;
        labels[cur - 1] = currentLabel;
        queue[tail++] = cur - 1;
      }
      if (x + 1 < width && !visited[cur + 1] && (mask[cur + 1] ?? 0) >= threshold) {
        visited[cur + 1] = 1;
        labels[cur + 1] = currentLabel;
        queue[tail++] = cur + 1;
      }
      if (y > 0 && !visited[cur - width] && (mask[cur - width] ?? 0) >= threshold) {
        visited[cur - width] = 1;
        labels[cur - width] = currentLabel;
        queue[tail++] = cur - width;
      }
      if (y + 1 < height && !visited[cur + width] && (mask[cur + width] ?? 0) >= threshold) {
        visited[cur + width] = 1;
        labels[cur + width] = currentLabel;
        queue[tail++] = cur + width;
      }
    }
    componentSizes.push(count);
  }

  return { labels, componentSizes, componentCount: currentLabel };
}

/**
 * Removes tiny disconnected foreground specks while retaining genuine
 * thin or secondary foreground components above `minComponentPixels`.
 */
export function removeSmallForegroundIslands(
  mask: Float32Array,
  width: number,
  height: number,
  threshold = 0.35,
  minComponentPixels = Math.max(24, Math.floor(width * height * 0.0008))
): { cleaned: Float32Array; componentCount: number } {
  const { labels, componentSizes, componentCount } = labelForegroundComponents(
    mask,
    width,
    height,
    threshold
  );

  if (componentCount === 0) {
    return { cleaned: new Float32Array(mask), componentCount: 0 };
  }

  let maxCompSize = 0;
  for (let c = 1; c <= componentCount; c++) {
    if ((componentSizes[c] ?? 0) > maxCompSize) {
      maxCompSize = componentSizes[c] ?? 0;
    }
  }
  const effectiveMin = Math.min(minComponentPixels, Math.max(12, Math.floor(maxCompSize * 0.02)));

  let keptComponents = 0;
  const keepLabel = new Uint8Array(componentCount + 1);
  for (let c = 1; c <= componentCount; c++) {
    const sz = componentSizes[c] ?? 0;
    if (sz >= effectiveMin || sz === maxCompSize) {
      keepLabel[c] = 1;
      keptComponents++;
    }
  }

  const cleaned = new Float32Array(mask);
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const lbl = labels[i] ?? 0;
    if (lbl > 0 && !keepLabel[lbl]) {
      cleaned[i] = 0;
    }
  }

  return { cleaned, componentCount: keptComponents };
}

/**
 * Fills small unintended interior transparent pinholes surrounded by foreground
 * without closing large intentional background cutouts.
 */
export function fillSmallInteriorHoles(
  mask: Float32Array,
  width: number,
  height: number,
  fgThreshold = 0.5,
  maxHolePixels = Math.max(48, Math.floor(width * height * 0.004))
): Float32Array {
  const n = width * height;
  const outsideBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const trySeed = (idx: number) => {
    if (!outsideBg[idx] && (mask[idx] ?? 0) < fgThreshold) {
      outsideBg[idx] = 1;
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

  const visited = new Uint8Array(n);
  const out = new Float32Array(mask);
  const compPixels = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    if (outsideBg[i] || visited[i] || (mask[i] ?? 0) >= fgThreshold) continue;
    let cHead = 0;
    let cTail = 0;
    compPixels[cTail++] = i;
    visited[i] = 1;

    while (cHead < cTail) {
      const cur = compPixels[cHead++]!;
      const x = cur % width;
      const y = (cur - x) / width;
      const neighbors = [
        x > 0 ? cur - 1 : -1,
        x + 1 < width ? cur + 1 : -1,
        y > 0 ? cur - width : -1,
        y + 1 < height ? cur + width : -1,
      ];
      for (const nb of neighbors) {
        if (nb >= 0 && !outsideBg[nb] && !visited[nb] && (mask[nb] ?? 0) < fgThreshold) {
          visited[nb] = 1;
          compPixels[cTail++] = nb;
        }
      }
    }

    if (cTail <= maxHolePixels) {
      for (let k = 0; k < cTail; k++) {
        out[compPixels[k]!] = 0.96;
      }
    }
  }

  return out;
}
