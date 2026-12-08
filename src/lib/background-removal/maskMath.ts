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

export function redmeanDistance(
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
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Extracts dominant RGB clusters purely from exterior background pixels
 * (border-reachable `mask <= 0.14`, falling back to outer perimeter samples)
 * so interior pockets and semi-transparent fringes can be checked against any
 * background color or multi-tone sweep.
 */
export function extractExteriorBgPalette(
  rgba: Uint8ClampedArray,
  mask: Float32Array,
  width: number,
  height: number,
  maxClusters = 6
): Array<[number, number, number]> {
  const n = width * height;
  const exterior = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  const trySeed = (idx: number) => {
    if (!exterior[idx] && (mask[idx] ?? 0) <= 0.14) {
      exterior[idx] = 1;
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

  const buckets = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  const step = Math.max(1, Math.floor(Math.sqrt(n / 4096)));

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = y * width + x;
      const isBorder = x < 2 || x >= width - 2 || y < 2 || y >= height - 2;
      if (tail > 0 ? !exterior[idx] : !isBorder) continue;
      const p = idx * 4;
      const r = rgba[p] ?? 0;
      const g = rgba[p + 1] ?? 0;
      const b = rgba[p + 2] ?? 0;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const entry = buckets.get(key);
      if (entry) {
        entry.count++;
        entry.sumR += r;
        entry.sumG += g;
        entry.sumB += b;
      } else {
        buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
      }
    }
  }

  if (buckets.size === 0) {
    return [[rgba[0] ?? 255, rgba[1] ?? 255, rgba[2] ?? 255]];
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, maxClusters)
    .map((c) => [
      Math.round(c.sumR / c.count),
      Math.round(c.sumG / c.count),
      Math.round(c.sumB / c.count),
    ]);
}

export function nearestPaletteRgb(
  r: number,
  g: number,
  b: number,
  palette: ReadonlyArray<[number, number, number]>
): { dist: number; rgb: [number, number, number] } {
  let bestDist = Number.POSITIVE_INFINITY;
  let bestRgb: [number, number, number] = palette[0] ?? [255, 255, 255];
  for (let i = 0; i < palette.length; i++) {
    const c = palette[i]!;
    const d = redmeanDistance(r, g, b, c[0], c[1], c[2]);
    if (d < bestDist) {
      bestDist = d;
      bestRgb = c;
    }
  }
  return { dist: bestDist, rgb: bestRgb };
}

/**
 * Classifies enclosed non-border components safely so genuine interior background
 * pockets (arm-torso gaps, chair rungs, handle cutouts) clear cleanly to `0` across
 * any background color, while foreground-matching dropout pinholes are preserved
 * without ever harming the foreground object.
 */
export function cleanInteriorPocketsColorAware(
  mask: Float32Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  exteriorPalette: ReadonlyArray<[number, number, number]>,
  options: {
    pocketThreshold?: number;
    maxFillHolePixels?: number;
  } = {}
): Float32Array {
  const pocketThreshold = options.pocketThreshold ?? 0.62;
  const maxFillHolePixels =
    options.maxFillHolePixels ?? Math.max(32, Math.floor(width * height * 0.003));
  const n = width * height;

  // Trace exterior background (pixels < 0.5 reachable from borders)
  const outsideBg = new Uint8Array(n);
  const extQueue = new Int32Array(n);
  let eHead = 0;
  let eTail = 0;

  const tryExt = (idx: number) => {
    if (!outsideBg[idx] && (mask[idx] ?? 0) < 0.5) {
      outsideBg[idx] = 1;
      extQueue[eTail++] = idx;
    }
  };
  for (let x = 0; x < width; x++) {
    tryExt(x);
    tryExt((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    tryExt(y * width);
    tryExt(y * width + (width - 1));
  }
  while (eHead < eTail) {
    const cur = extQueue[eHead++]!;
    const x = cur % width;
    const y = (cur - x) / width;
    if (x > 0) tryExt(cur - 1);
    if (x + 1 < width) tryExt(cur + 1);
    if (y > 0) tryExt(cur - width);
    if (y + 1 < height) tryExt(cur + width);
  }

  const visited = new Uint8Array(n);
  const out = new Float32Array(mask);
  const compPixels = new Int32Array(n);
  const ringVisited = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    if (outsideBg[i] || visited[i] || (mask[i] ?? 0) >= pocketThreshold) continue;

    let cHead = 0;
    let cTail = 0;
    compPixels[cTail++] = i;
    visited[i] = 1;

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumMask = 0;
    let ringR = 0;
    let ringG = 0;
    let ringB = 0;
    let ringCount = 0;
    const ringIndices: number[] = [];

    while (cHead < cTail) {
      const cur = compPixels[cHead++]!;
      sumMask += mask[cur] ?? 0;
      const cp = cur * 4;
      sumR += rgba[cp] ?? 0;
      sumG += rgba[cp + 1] ?? 0;
      sumB += rgba[cp + 2] ?? 0;

      const x = cur % width;
      const y = (cur - x) / width;
      const neighbors = [
        x > 0 ? cur - 1 : -1,
        x + 1 < width ? cur + 1 : -1,
        y > 0 ? cur - width : -1,
        y + 1 < height ? cur + width : -1,
      ];
      for (const nb of neighbors) {
        if (nb < 0) continue;
        const m = mask[nb] ?? 0;
        if (!outsideBg[nb] && !visited[nb] && m < pocketThreshold) {
          visited[nb] = 1;
          compPixels[cTail++] = nb;
        } else if (m >= 0.72 && !ringVisited[nb]) {
          ringVisited[nb] = 1;
          ringIndices.push(nb);
          const np = nb * 4;
          ringR += rgba[np] ?? 0;
          ringG += rgba[np + 1] ?? 0;
          ringB += rgba[np + 2] ?? 0;
          ringCount++;
        }
      }
    }

    for (const rIdx of ringIndices) ringVisited[rIdx] = 0;

    const meanR = sumR / Math.max(1, cTail);
    const meanG = sumG / Math.max(1, cTail);
    const meanB = sumB / Math.max(1, cTail);
    const bgMatch = nearestPaletteRgb(meanR, meanG, meanB, exteriorPalette);

    const fgRingR = ringCount > 0 ? ringR / ringCount : meanR;
    const fgRingG = ringCount > 0 ? ringG / ringCount : meanG;
    const fgRingB = ringCount > 0 ? ringB / ringCount : meanB;
    const distToFgRing =
      ringCount > 0
        ? redmeanDistance(meanR, meanG, meanB, fgRingR, fgRingG, fgRingB)
        : Number.POSITIVE_INFINITY;

    const meanMask = sumMask / Math.max(1, cTail);
    const maxBgDistAllowed = meanMask < 0.38 ? 82 : 48;
    const isConfirmedBgPocket =
      bgMatch.dist <= maxBgDistAllowed &&
      (ringCount === 0 ||
        distToFgRing > Math.max(bgMatch.dist * 1.42, bgMatch.dist + 16));

    if (isConfirmedBgPocket) {
      for (let k = 0; k < cTail; k++) {
        const pxIdx = compPixels[k]!;
        const pp = pxIdx * 4;
        const pxBg = nearestPaletteRgb(
          rgba[pp] ?? 0,
          rgba[pp + 1] ?? 0,
          rgba[pp + 2] ?? 0,
          exteriorPalette
        ).dist;
        const pxFg =
          ringCount > 0
            ? redmeanDistance(
                rgba[pp] ?? 0,
                rgba[pp + 1] ?? 0,
                rgba[pp + 2] ?? 0,
                fgRingR,
                fgRingG,
                fgRingB
              )
            : Number.POSITIVE_INFINITY;

        if (pxBg <= maxBgDistAllowed + 8 && pxBg < pxFg * 0.85) {
          out[pxIdx] = 0;
        }
      }
    } else if (
      cTail <= maxFillHolePixels &&
      ringCount > 0 &&
      distToFgRing <= bgMatch.dist * 1.1
    ) {
      // Genuine foreground-matching pinhole -> restore alpha safely without filling real background gaps
      for (let k = 0; k < cTail; k++) {
        out[compPixels[k]!] = Math.max(out[compPixels[k]!] ?? 0, 0.96);
      }
    }
  }

  return out;
}
