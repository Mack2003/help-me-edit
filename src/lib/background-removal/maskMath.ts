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
        out[compPixels[k]!] = 1;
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
    backdropType?: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none";
    dominantBgRgb?: [number, number, number];
    aggressive?: boolean;
  } = {}
): Float32Array {
  const aggressive = Boolean(options.aggressive);
  const pocketThreshold = options.pocketThreshold ?? (aggressive ? 0.76 : 0.62);
  const maxFillHolePixels =
    options.maxFillHolePixels ?? Math.max(32, Math.floor(width * height * 0.003));
  const backdropType = options.backdropType ?? "solid";
  const domBg = options.dominantBgRgb ?? exteriorPalette[0] ?? [255, 255, 255];
  const isKeyedScreen = backdropType === "green-screen" || backdropType === "blue-screen";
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
        } else if (m >= Math.max(0.72, pocketThreshold) && !ringVisited[nb]) {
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

    // Element-wise ring contrast avoids false similarity when ring has two opposite tones
    let contrastingRingPixels = 0;
    const minContrastBar = Math.max(bgMatch.dist * 1.32, bgMatch.dist + 14);
    for (const rIdx of ringIndices) {
      const rp = rIdx * 4;
      const d = redmeanDistance(
        meanR,
        meanG,
        meanB,
        rgba[rp] ?? 0,
        rgba[rp + 1] ?? 0,
        rgba[rp + 2] ?? 0
      );
      if (d > minContrastBar) contrastingRingPixels++;
      ringVisited[rIdx] = 0;
    }
    const ringContrastFraction = ringCount > 0 ? contrastingRingPixels / ringCount : 1;

    const meanMask = sumMask / Math.max(1, cTail);
    const maxBgDistAllowed =
      meanMask < 0.38 ? (aggressive ? 96 : 82) : aggressive ? 66 : 52;
    const confirmedScreenMean =
      isKeyedScreen &&
      isConfirmedBackdropColor(
        meanR,
        meanG,
        meanB,
        domBg[0],
        domBg[1],
        domBg[2],
        backdropType,
        64
      );
    const ringHasContrast =
      ringCount === 0 ||
      distToFgRing > Math.max(bgMatch.dist * 1.36, bgMatch.dist + 14) ||
      ringContrastFraction >= 0.55;

    const isConfirmedBgPocket =
      (bgMatch.dist <= maxBgDistAllowed && ringHasContrast) ||
      (confirmedScreenMean && meanMask < pocketThreshold && ringContrastFraction >= 0.45);

    if (isConfirmedBgPocket) {
      for (let k = 0; k < cTail; k++) {
        const pxIdx = compPixels[k]!;
        const pp = pxIdx * 4;
        const pr = rgba[pp] ?? 0;
        const pg = rgba[pp + 1] ?? 0;
        const pb = rgba[pp + 2] ?? 0;
        const pxBg = nearestPaletteRgb(pr, pg, pb, exteriorPalette).dist;
        const pxFg =
          ringCount > 0
            ? redmeanDistance(pr, pg, pb, fgRingR, fgRingG, fgRingB)
            : Number.POSITIVE_INFINITY;
        const pxConfirmedScreen =
          isKeyedScreen &&
          isConfirmedBackdropColor(pr, pg, pb, domBg[0], domBg[1], domBg[2], backdropType, 64);

        if (
          pxConfirmedScreen ||
          (pxBg <= maxBgDistAllowed + 14 && (pxBg < pxFg * 0.92 || ringContrastFraction >= 0.55))
        ) {
          out[pxIdx] = 0;
        }
      }
    } else if (
      cTail <= maxFillHolePixels &&
      ringCount > 0 &&
      distToFgRing <= bgMatch.dist * 1.1 &&
      !confirmedScreenMean
    ) {
      // Genuine foreground-matching pinhole -> restore alpha safely without filling real background gaps
      for (let k = 0; k < cTail; k++) {
        out[compPixels[k]!] = 1;
      }
    }
  }

  return out;
}

function normalizedChromaPair(r: number, g: number, b: number): [number, number] {
  const sum = r + g + b + 1e-3;
  return [r / sum, g / sum];
}

function lumaUnit(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Extracts dominant RGB clusters directly from outer image perimeter margins
 * so background color estimation stays anchored to true exterior backdrop
 * even when foreground objects touch part of a border.
 */
export function extractPerimeterBgPalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  maxClusters = 4
): Array<[number, number, number]> {
  const buckets = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  const marginX = Math.max(2, Math.floor(width * 0.06));
  const marginY = Math.max(2, Math.floor(height * 0.06));
  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(height / 48));

  for (let y = 0; y < height; y += stepY) {
    const isRowMargin = y < marginY || y >= height - marginY;
    for (let x = 0; x < width; x += stepX) {
      if (!isRowMargin && x >= marginX && x < width - marginX) continue;
      const p = (y * width + x) * 4;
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

function buildLocalBackdropGrid(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  bgPalette: ReadonlyArray<[number, number, number]>
): { gridR: Float32Array; gridG: Float32Array; gridB: Float32Array; cols: number; rows: number; cellW: number; cellH: number; noiseFloor: number } {
  const dom = bgPalette[0] ?? [255, 255, 255];
  const [domCr, domCg] = normalizedChromaPair(dom[0], dom[1], dom[2]);
  const domLuma = lumaUnit(dom[0], dom[1], dom[2]);
  const isNeutralBg =
    Math.max(dom[0], dom[1], dom[2]) - Math.min(dom[0], dom[1], dom[2]) <= 34;

  const cols = Math.max(4, Math.min(14, Math.round(width / 24)));
  const rows = Math.max(4, Math.min(14, Math.round(height / 24)));
  const cellW = width / cols;
  const cellH = height / rows;

  const cellCount = cols * rows;
  const sumR = new Float64Array(cellCount);
  const sumG = new Float64Array(cellCount);
  const sumB = new Float64Array(cellCount);
  const counts = new Int32Array(cellCount);

  const stepX = Math.max(1, Math.floor(width / 192));
  const stepY = Math.max(1, Math.floor(height / 192));
  let noiseSum = 0;
  let noiseSamples = 0;

  for (let y = 0; y < height; y += stepY) {
    const gy = Math.min(rows - 1, Math.floor(y / cellH));
    for (let x = 0; x < width; x += stepX) {
      const gx = Math.min(cols - 1, Math.floor(x / cellW));
      const p = (y * width + x) * 4;
      const r = rgba[p] ?? 0;
      const g = rgba[p + 1] ?? 0;
      const b = rgba[p + 2] ?? 0;
      const [cr, cg] = normalizedChromaPair(r, g, b);
      const chromaDiff = Math.hypot(cr - domCr, cg - domCg);
      const lumaDiff = Math.abs(lumaUnit(r, g, b) - domLuma);
      const dGlobal = redmeanDistance(r, g, b, dom[0], dom[1], dom[2]);

      const matchesChroma = isNeutralBg
        ? Math.max(r, g, b) - Math.min(r, g, b) <= 42 && lumaDiff <= 0.34
        : chromaDiff <= 0.095 && lumaDiff <= 0.38;

      if (dGlobal <= 68 || matchesChroma) {
        const cIdx = gy * cols + gx;
        sumR[cIdx] = (sumR[cIdx] ?? 0) + r;
        sumG[cIdx] = (sumG[cIdx] ?? 0) + g;
        sumB[cIdx] = (sumB[cIdx] ?? 0) + b;
        counts[cIdx] = (counts[cIdx] ?? 0) + 1;
        if (dGlobal <= 56) {
          noiseSum += dGlobal;
          noiseSamples++;
        }
      }
    }
  }

  const gridR = new Float32Array(cellCount);
  const gridG = new Float32Array(cellCount);
  const gridB = new Float32Array(cellCount);
  const hasCell = new Uint8Array(cellCount);

  for (let i = 0; i < cellCount; i++) {
    const cnt = counts[i] ?? 0;
    if (cnt >= 2) {
      gridR[i] = (sumR[i] ?? 0) / cnt;
      gridG[i] = (sumG[i] ?? 0) / cnt;
      gridB[i] = (sumB[i] ?? 0) / cnt;
      hasCell[i] = 1;
    } else {
      gridR[i] = dom[0];
      gridG[i] = dom[1];
      gridB[i] = dom[2];
    }
  }

  // Smooth & fill missing cells from valid neighbors
  const smoothR = new Float32Array(gridR);
  const smoothG = new Float32Array(gridG);
  const smoothB = new Float32Array(gridB);
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      let sR = 0;
      let sG = 0;
      let sB = 0;
      let wSum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
          const ni = ny * cols + nx;
          const w = hasCell[ni] ? (dx === 0 && dy === 0 ? 3 : 1) : 0;
          if (w > 0) {
            sR += (gridR[ni] ?? 0) * w;
            sG += (gridG[ni] ?? 0) * w;
            sB += (gridB[ni] ?? 0) * w;
            wSum += w;
          }
        }
      }
      const idx = gy * cols + gx;
      if (wSum > 0) {
        smoothR[idx] = sR / wSum;
        smoothG[idx] = sG / wSum;
        smoothB[idx] = sB / wSum;
      }
    }
  }

  const noiseFloor = noiseSamples > 0 ? noiseSum / noiseSamples : 10;
  return { gridR: smoothR, gridG: smoothG, gridB: smoothB, cols, rows, cellW, cellH, noiseFloor };
}

function sampleLocalBg(
  x: number,
  y: number,
  grid: ReturnType<typeof buildLocalBackdropGrid>
): [number, number, number] {
  const gx = Math.min(grid.cols - 1, Math.max(0, Math.floor(x / grid.cellW)));
  const gy = Math.min(grid.rows - 1, Math.max(0, Math.floor(y / grid.cellH)));
  const idx = gy * grid.cols + gx;
  return [grid.gridR[idx] ?? 255, grid.gridG[idx] ?? 255, grid.gridB[idx] ?? 255];
}

function backdropContrastDistance(
  r: number,
  g: number,
  b: number,
  bgR: number,
  bgG: number,
  bgB: number
): number {
  const dRedmean = redmeanDistance(r, g, b, bgR, bgG, bgB);
  const [cr, cg] = normalizedChromaPair(r, g, b);
  const [bCr, bCg] = normalizedChromaPair(bgR, bgG, bgB);
  const dChroma = Math.hypot(cr - bCr, cg - bCg) * 260;
  const dLuma = Math.abs(lumaUnit(r, g, b) - lumaUnit(bgR, bgG, bgB)) * 220;
  const isNeutralBg =
    Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB) <= 34;

  if (isNeutralBg) {
    return Math.max(dRedmean, dChroma * 1.1, dLuma);
  }
  return Math.max(dRedmean * 0.72, dChroma * 1.15);
}

export interface FineDetailSceneReport {
  isFineDetailScene: boolean;
  bgCoverageRatio: number;
  fgPixelRatio: number;
  thinStrokeRatio: number;
  dominantBgRgb: [number, number, number];
  borderInlierRatio: number;
}

/**
 * Analyzes whether an image or video frame primarily contains crisp, thin
 * high-contrast details (e.g. text/lettering on a page, fine diagrams, filigree)
 * over a detectable backdrop, versus a solid bulk subject.
 */
export function detectFineDetailBackdropScene(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): FineDetailSceneReport {
  const palette = extractPerimeterBgPalette(rgba, width, height, 3);
  const dom = palette[0] ?? [255, 255, 255];

  if (width < 12 || height < 12) {
    return {
      isFineDetailScene: false,
      bgCoverageRatio: 0,
      fgPixelRatio: 0,
      thinStrokeRatio: 0,
      dominantBgRgb: dom,
      borderInlierRatio: 0,
    };
  }

  // Downsample to resolution-normalized <= 220px grid so stroke thickness
  // classification stays consistent across 240p..4K inputs.
  const scale = Math.min(1, 220 / Math.max(1, width, height));
  const sw = Math.max(16, Math.round(width * scale));
  const sh = Math.max(16, Math.round(height * scale));
  const small = new Uint8ClampedArray(sw * sh * 4);
  for (let sy = 0; sy < sh; sy++) {
    const oy = Math.min(height - 1, Math.floor(((sy + 0.5) / sh) * height));
    for (let sx = 0; sx < sw; sx++) {
      const ox = Math.min(width - 1, Math.floor(((sx + 0.5) / sw) * width));
      const sp = (oy * width + ox) * 4;
      const dp = (sy * sw + sx) * 4;
      small[dp] = rgba[sp] ?? 0;
      small[dp + 1] = rgba[sp + 1] ?? 0;
      small[dp + 2] = rgba[sp + 2] ?? 0;
      small[dp + 3] = 255;
    }
  }

  // Verify dominant border consistency (using top border clusters + smooth lighting chromaticity)
  const [domCr, domCg] = normalizedChromaPair(dom[0], dom[1], dom[2]);
  const domLuma = lumaUnit(dom[0], dom[1], dom[2]);
  const isNeutralDom =
    Math.max(dom[0], dom[1], dom[2]) - Math.min(dom[0], dom[1], dom[2]) <= 34;
  const bMarginX = Math.max(1, Math.floor(sw * 0.06));
  const bMarginY = Math.max(1, Math.floor(sh * 0.06));
  let bTotal = 0;
  let bInliers = 0;
  for (let y = 0; y < sh; y++) {
    const rowEdge = y < bMarginY || y >= sh - bMarginY;
    for (let x = 0; x < sw; x++) {
      if (!rowEdge && x >= bMarginX && x < sw - bMarginX) continue;
      bTotal++;
      const p = (y * sw + x) * 4;
      const r = small[p] ?? 0;
      const g = small[p + 1] ?? 0;
      const b = small[p + 2] ?? 0;
      const paletteDist = nearestPaletteRgb(r, g, b, palette).dist;
      const [cr, cg] = normalizedChromaPair(r, g, b);
      const chromaDiff = Math.hypot(cr - domCr, cg - domCg);
      const lumaDiff = Math.abs(lumaUnit(r, g, b) - domLuma);
      const sameNeutralShade =
        isNeutralDom &&
        Math.max(r, g, b) - Math.min(r, g, b) <= 38 &&
        lumaDiff <= 0.28;
      if (paletteDist <= 68 || sameNeutralShade || (chromaDiff <= 0.075 && lumaDiff <= 0.28)) {
        bInliers++;
      }
    }
  }
  const borderInlierRatio = bTotal > 0 ? bInliers / bTotal : 0;

  if (borderInlierRatio < 0.68) {
    return {
      isFineDetailScene: false,
      bgCoverageRatio: 0,
      fgPixelRatio: 0,
      thinStrokeRatio: 0,
      dominantBgRgb: dom,
      borderInlierRatio,
    };
  }

  const grid = buildLocalBackdropGrid(small, sw, sh, palette);
  const bgThresh = Math.max(28, Math.min(48, grid.noiseFloor * 1.9 + 18));
  const fgThresh = bgThresh + 20;

  const sn = sw * sh;
  const isBg = new Uint8Array(sn);
  const isFg = new Uint8Array(sn);
  let bgCount = 0;
  let fgCount = 0;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = y * sw + x;
      const p = idx * 4;
      const [lr, lg, lb] = sampleLocalBg(x, y, grid);
      const d = backdropContrastDistance(
        small[p] ?? 0,
        small[p + 1] ?? 0,
        small[p + 2] ?? 0,
        lr,
        lg,
        lb
      );
      if (d <= bgThresh) {
        isBg[idx] = 1;
        bgCount++;
      } else if (d >= fgThresh) {
        isFg[idx] = 1;
        fgCount++;
      }
    }
  }

  let thinFg = 0;
  const adjR = 3;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = y * sw + x;
      if (!isFg[idx]) continue;
      let nearBg = false;
      for (let d = 1; d <= adjR; d++) {
        if (
          (x - d >= 0 && isBg[idx - d]) ||
          (x + d < sw && isBg[idx + d]) ||
          (y - d >= 0 && isBg[idx - d * sw]) ||
          (y + d < sh && isBg[idx + d * sw])
        ) {
          nearBg = true;
          break;
        }
      }
      if (nearBg) thinFg++;
    }
  }

  const bgCoverageRatio = bgCount / Math.max(1, sn);
  const fgPixelRatio = fgCount / Math.max(1, sn);
  const thinStrokeRatio = fgCount > 0 ? thinFg / fgCount : 0;

  const isFineDetailScene =
    borderInlierRatio >= 0.7 &&
    bgCoverageRatio >= 0.48 &&
    fgPixelRatio >= 0.002 &&
    fgPixelRatio <= 0.46 &&
    thinStrokeRatio >= 0.56;

  return {
    isFineDetailScene,
    bgCoverageRatio,
    fgPixelRatio,
    thinStrokeRatio,
    dominantBgRgb: dom,
    borderInlierRatio,
  };
}

/**
 * Generates an illumination-adaptive, foreground-outline-preserving matte [0..1]:
 * - Analyzes perimeter background colors & adapts locally across page/backdrop shading.
 * - In `fineDetailMode` (e.g., text/letters on a page), cleanly removes both outer
 *   page and enclosed letter counters (`O`, `A`, `e`, `B`) while locking crisp solid strokes to 1.0.
 * - In standard object mode, uses border-connected flood fill + contrast-verified
 *   interior pocket removal so same-color object interiors remain strictly protected at 1.0.
 */
export function computeAdaptiveBackdropExclusionMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    fineDetailMode?: boolean;
    toleranceBoost?: number;
  } = {}
): Float32Array {
  const n = width * height;
  if (n === 0) return new Float32Array(0);

  const palette = extractPerimeterBgPalette(rgba, width, height, 4);
  const grid = buildLocalBackdropGrid(rgba, width, height, palette);
  const fineDetail = options.fineDetailMode ?? false;
  const boost = options.toleranceBoost ?? 0;

  const lowThresh = Math.max(20, Math.min(58, grid.noiseFloor * 1.7 + 16 + boost));
  const softSpan = fineDetail ? 26 : 36;
  const highThresh = lowThresh + softSpan;

  const distMap = new Float32Array(n);
  const rawProb = new Float32Array(n);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const [lr, lg, lb] = sampleLocalBg(x, y, grid);
      const d = backdropContrastDistance(
        rgba[p] ?? 0,
        rgba[p + 1] ?? 0,
        rgba[p + 2] ?? 0,
        lr,
        lg,
        lb
      );
      distMap[idx] = d;
      if (d <= lowThresh) {
        rawProb[idx] = 0;
      } else if (d >= highThresh) {
        rawProb[idx] = 1;
      } else {
        const t = (d - lowThresh) / softSpan;
        rawProb[idx] = t < 0 ? 0 : t > 1 ? 1 : t;
      }
    }
  }

  if (fineDetail) {
    // Boost crisp stroke cores to solid 1.0 and only drop tiny 1-2px compression flecks
    const sharpened = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = rawProb[i] ?? 0;
      sharpened[i] = v >= 0.7 ? 1 : v <= 0.08 ? 0 : v;
    }
    const { cleaned } = removeSmallForegroundIslands(sharpened, width, height, 0.45, 2);
    return cleaned;
  }

  // Standard outline-protected mode: flood-fill border-connected backdrop first
  // so same-color interior highlights/clothing inside solid objects stay 1.0.
  const visitedBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const connectThresh = lowThresh + softSpan * 0.58;

  const trySeed = (idx: number) => {
    if (!visitedBg[idx] && (distMap[idx] ?? 999) <= connectThresh) {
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

  const outlineMask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    outlineMask[i] = visitedBg[i] ? rawProb[i] ?? 0 : 1;
  }

  // Now inspect ONLY enclosed contrasting pockets that closely match backdrop AND
  // contrast strongly with their surrounding foreground boundary ring (e.g., arm-torso
  // gap or enclosed chair gap), leaving matching foreground body interiors intact!
  const exteriorPalette = extractExteriorBgPalette(rgba, outlineMask, width, height, 6);
  const enclosedChecked = cleanInteriorPocketsColorAware(
    outlineMask.map((v, idx) => (visitedBg[idx] ? v : (rawProb[idx] ?? 0) < 0.2 ? 0.35 : v)),
    rgba,
    width,
    height,
    exteriorPalette,
    {
      pocketThreshold: 0.45,
      maxFillHolePixels: Math.max(24, Math.floor(n * 0.002)),
    }
  );

  // Restore any non-confirmed unvisited interior pixel back to 1.0 so same-color
  // body parts never lose opacity
  const result = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (visitedBg[i]) {
      result[i] = outlineMask[i] ?? 0;
    } else if ((enclosedChecked[i] ?? 1) <= 0.05) {
      result[i] = 0;
    } else {
      result[i] = 1;
    }
  }
  return result;
}

function rgbHueDegrees(r: number, g: number, b: number): number {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const delta = maxC - minC;
  if (delta <= 1e-3) return 0;
  let h = 0;
  if (maxC === r) h = ((g - b) / delta) % 6;
  else if (maxC === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

function circularHueDistance(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
}

/**
 * Distinguishes true chroma screen pixels (including shadowed screen & bright additive
 * screen glow) from bright white/neutral spill surfaces and pastel/mint/teal object paints.
 */
export function isConfirmedBackdropColor(
  r: number,
  g: number,
  b: number,
  bgR: number,
  bgG: number,
  bgB: number,
  backdropType: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none" = "solid",
  toleranceDist = 52
): boolean {
  const sum = r + g + b + 1e-3;
  const bgSum = bgR + bgG + bgB + 1e-3;
  const gNorm = g / sum;
  const bNorm = b / sum;
  const bgGNorm = bgG / bgSum;
  const bgBNorm = bgB / bgSum;

  const isGreenBg =
    backdropType === "green-screen" ||
    (backdropType !== "white" &&
      backdropType !== "black" &&
      bgG > 60 &&
      bgG > Math.max(bgR, bgB) * 1.2);
  if (isGreenBg) {
    const maxRB = Math.max(r, b);
    const minRB = Math.min(r, b);
    const excess = g - maxRB;
    const purity = excess / Math.max(1, g);
    const minorRatio = minRB / Math.max(1, g);
    // Reject bright neutral/white spill-tinted surfaces and pastel mint/sage/teal object paints
    if (g <= maxRB * 1.15 || excess < 16 || purity < 0.14) {
      return false;
    }
    if (minorRatio >= 0.42 && purity < 0.44) {
      return false;
    }
    // Anchor against sampled green screen hue & channel dominance so both dark shadow
    // green and warm headlight glow green classify as screen while mint/cyan paints do not
    if (bgG > 60 && bgG > Math.max(bgR, bgB) * 1.2) {
      const bgPurity = (bgG - Math.max(bgR, bgB)) / Math.max(1, bgG);
      const hueDiff = circularHueDistance(
        rgbHueDegrees(r, g, b),
        rgbHueDegrees(bgR, bgG, bgB)
      );
      const maxHueShift = 22 + Math.min(18, toleranceDist * 0.16);
      if (hueDiff > maxHueShift || purity < Math.max(0.28, bgPurity * 0.45)) {
        return false;
      }
      if (bgGNorm - gNorm > 0.25 || (bgGNorm - gNorm > 0.15 && purity < 0.5)) {
        return false;
      }
    }
    return true;
  }

  const isBlueBg =
    backdropType === "blue-screen" ||
    (backdropType !== "white" &&
      backdropType !== "black" &&
      bgB > 60 &&
      bgB > bgR * 1.2 &&
      bgB > bgG * 1.14);
  if (isBlueBg) {
    const maxRG = Math.max(r, g);
    const minRG = Math.min(r, g);
    const excess = b - maxRG;
    const purity = excess / Math.max(1, b);
    const minorRatio = minRG / Math.max(1, b);
    if (b <= maxRG * 1.15 || excess < 16 || purity < 0.14) {
      return false;
    }
    if (minorRatio >= 0.42 && purity < 0.44) {
      return false;
    }
    if (bgB > 60 && bgB > bgR * 1.2 && bgB > bgG * 1.14) {
      const bgPurity = (bgB - Math.max(bgR, bgG)) / Math.max(1, bgB);
      const hueDiff = circularHueDistance(
        rgbHueDegrees(r, g, b),
        rgbHueDegrees(bgR, bgG, bgB)
      );
      const maxHueShift = 22 + Math.min(18, toleranceDist * 0.16);
      if (hueDiff > maxHueShift || purity < Math.max(0.28, bgPurity * 0.45)) {
        return false;
      }
      if (bgBNorm - bNorm > 0.25 || (bgBNorm - bNorm > 0.15 && purity < 0.5)) {
        return false;
      }
    }
    return true;
  }

  return redmeanDistance(r, g, b, bgR, bgG, bgB) <= toleranceDist;
}

/**
 * Shape-first object completion: expands strictly from high-confidence AI object seeds
 * (`mask >= 0.80` & non-backdrop) across smooth continuous non-backdrop surface gradients
 * (`redmean <= 34`). Recovering dipped saliency regions (such as pastel/mint car doors
 * next to confident roofs/tires) without EVER promoting disconnected exterior green halos.
 */
export function propagateConnectedObjectShape(
  mask: Float32Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  backdropType: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none",
  bgRgb: Readonly<[number, number, number]>,
  visitedExteriorBg?: Uint8Array
): Float32Array {
  const n = width * height;
  const out = new Float32Array(mask);
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const [bgR, bgG, bgB] = bgRgb;

  for (let i = 0; i < n; i++) {
    if ((mask[i] ?? 0) >= 0.8 && !(visitedExteriorBg?.[i])) {
      const p = i * 4;
      if (
        !isConfirmedBackdropColor(
          rgba[p] ?? 0,
          rgba[p + 1] ?? 0,
          rgba[p + 2] ?? 0,
          bgR,
          bgG,
          bgB,
          backdropType,
          56
        )
      ) {
        visited[i] = 1;
        queue[tail++] = i;
      }
    }
  }

  while (head < tail) {
    const cur = queue[head++]!;
    const cx = cur % width;
    const cy = (cur - cx) / width;
    const cp = cur * 4;
    const cr = rgba[cp] ?? 0;
    const cg = rgba[cp + 1] ?? 0;
    const cb = rgba[cp + 2] ?? 0;

    const tryNeighbor = (nx: number, ny: number) => {
      const ni = ny * width + nx;
      if (visited[ni]) return;
      if (visitedExteriorBg?.[ni] && (mask[ni] ?? 0) < 0.4) return;
      const np = ni * 4;
      const nr = rgba[np] ?? 0;
      const ng = rgba[np + 1] ?? 0;
      const nb = rgba[np + 2] ?? 0;

      if (isConfirmedBackdropColor(nr, ng, nb, bgR, bgG, bgB, backdropType, 62)) return;
      if (redmeanDistance(cr, cg, cb, nr, ng, nb) > 34) return;

      visited[ni] = 1;
      queue[tail++] = ni;
      if ((out[ni] ?? 0) < 0.94) {
        out[ni] = 0.96;
      }
    };

    if (cx > 0) tryNeighbor(cx - 1, cy);
    if (cx + 1 < width) tryNeighbor(cx + 1, cy);
    if (cy > 0) tryNeighbor(cx, cy - 1);
    if (cy + 1 < height) tryNeighbor(cx, cy + 1);
  }

  return out;
}

/**
 * Peels exterior-connected screen halos, headlight green blooms, and dark shadow fringes
 * starting strictly from transparent exterior (`mask <= 0.14`), stopping cleanly at
 * sharp non-screen object outlines (mint paint, bumpers, headlights, dark tires, leaves).
 */
export function peelExteriorScreenHalo(
  mask: Float32Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  exteriorPalette: ReadonlyArray<[number, number, number]>,
  backdropType: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none" = "solid",
  options: { maxDepth?: number; refineMode?: boolean } = {}
): Float32Array {
  const n = width * height;
  if (n === 0 || exteriorPalette.length === 0) return mask;
  const isKeyedScreen = backdropType === "green-screen" || backdropType === "blue-screen";
  const refineMode = Boolean(options.refineMode);
  const maxDepth = options.maxDepth ?? (refineMode ? 24 : 18);
  const out = new Float32Array(mask);
  const depth = new Int16Array(n);
  depth.fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;

  for (let i = 0; i < n; i++) {
    if ((out[i] ?? 0) <= 0.14) {
      depth[i] = 0;
      queue[tail++] = i;
    }
  }

  const domBg = exteriorPalette[0]!;
  while (head < tail) {
    const cur = queue[head++]!;
    const d = depth[cur]!;
    if (d >= maxDepth) continue;
    const x = cur % width;
    const y = (cur - x) / width;

    const visit = (ni: number) => {
      if (depth[ni] !== -1) return;
      const curA = out[ni] ?? 0;
      const p = ni * 4;
      const r = rgba[p] ?? 0;
      const g = rgba[p + 1] ?? 0;
      const b = rgba[p + 2] ?? 0;

      let shouldPeel = false;
      if (isKeyedScreen) {
        const confirmed = isConfirmedBackdropColor(
          r,
          g,
          b,
          domBg[0],
          domBg[1],
          domBg[2],
          backdropType,
          68
        );
        const paletteMatch = nearestPaletteRgb(r, g, b, exteriorPalette).dist;
        const maxAlphaToPeel =
          paletteMatch <= 46 ? 0.99 : confirmed ? (refineMode ? 0.97 : 0.93) : 0;
        if (confirmed && curA < maxAlphaToPeel) {
          shouldPeel = true;
        } else if (
          backdropType === "green-screen" &&
          g - Math.max(r, b) >= 44 &&
          Math.min(r, b) <= g * 0.4 &&
          paletteMatch <= 135 &&
          curA < 0.92
        ) {
          shouldPeel = true;
        } else if (
          backdropType === "blue-screen" &&
          b - Math.max(r, g) >= 44 &&
          Math.min(r, g) <= b * 0.4 &&
          paletteMatch <= 135 &&
          curA < 0.92
        ) {
          shouldPeel = true;
        }
      } else if (backdropType !== "none") {
        const bgDist = nearestPaletteRgb(r, g, b, exteriorPalette).dist;
        if (bgDist <= (refineMode ? 38 : 30) && curA < (refineMode ? 0.8 : 0.68)) {
          shouldPeel = true;
        }
      }

      if (shouldPeel) {
        out[ni] = 0;
        depth[ni] = d + 1;
        queue[tail++] = ni;
      }
    };

    if (x > 0) visit(cur - 1);
    if (x + 1 < width) visit(cur + 1);
    if (y > 0) visit(cur - width);
    if (y + 1 < height) visit(cur + width);
  }

  return out;
}

/**
 * Projects an observed boundary color onto the linear blend segment `bg -> fg`,
 * returning the optical foreground contribution in `[0..1]` (or `null` when
 * local foreground and background colors are too similar to distinguish optically).
 */
export function computeOpticalForegroundFraction(
  r: number,
  g: number,
  b: number,
  bgRgb: Readonly<[number, number, number]>,
  fgRgb: Readonly<[number, number, number]>
): number | null {
  const dR = fgRgb[0] - bgRgb[0];
  const dG = fgRgb[1] - bgRgb[1];
  const dB = fgRgb[2] - bgRgb[2];
  const lenSq = dR * dR + dG * dG + dB * dB;
  if (lenSq < 120) return null;

  const proj =
    ((r - bgRgb[0]) * dR + (g - bgRgb[1]) * dG + (b - bgRgb[2]) * dB) / lenSq;
  return proj < 0 ? 0 : proj > 1 ? 1 : proj;
}

export interface PreCutoutAlphaAnalysis {
  hasPreExistingCutout: boolean;
  borderTransparentRatio: number;
  fringePalette: Array<[number, number, number]>;
  inferredBackdropType: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none";
}

/**
 * Detects whether an input image already carries a transparent cutout alpha channel
 * and extracts the dominant leftover backdrop fringe palette from semi-transparent edge
 * or pocket pixels.
 */
export function analyzePreCutoutAlpha(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): PreCutoutAlphaAnalysis {
  const n = width * height;
  if (n === 0) {
    return {
      hasPreExistingCutout: false,
      borderTransparentRatio: 0,
      fringePalette: [],
      inferredBackdropType: "none",
    };
  }

  const marginX = Math.max(1, Math.floor(width * 0.06));
  const marginY = Math.max(1, Math.floor(height * 0.06));
  const stepX = Math.max(1, Math.floor(width / 96));
  const stepY = Math.max(1, Math.floor(height / 96));

  let borderTotal = 0;
  let borderTransparent = 0;
  const buckets = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();

  for (let y = 0; y < height; y += stepY) {
    const isRowMargin = y < marginY || y >= height - marginY;
    for (let x = 0; x < width; x += stepX) {
      const idx = y * width + x;
      const p = idx * 4;
      const a = rgba[p + 3] ?? 255;

      if (isRowMargin || x < marginX || x >= width - marginX) {
        borderTotal++;
        if (a <= 25) borderTransparent++;
      }

      if (a >= 10 && a <= 232) {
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
  }

  const borderTransparentRatio = borderTotal > 0 ? borderTransparent / borderTotal : 0;
  const hasPreExistingCutout = borderTransparentRatio >= 0.35;

  const fringePalette = Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map(
      (c): [number, number, number] => [
        Math.round(c.sumR / c.count),
        Math.round(c.sumG / c.count),
        Math.round(c.sumB / c.count),
      ]
    );

  let inferredBackdropType: PreCutoutAlphaAnalysis["inferredBackdropType"] = "none";
  if (fringePalette.length > 0) {
    const [r, g, b] = fringePalette[0]!;
    const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const span = Math.max(r, g, b) - Math.min(r, g, b);
    if (g > 75 && g > r * 1.18 && g > b * 1.18) inferredBackdropType = "green-screen";
    else if (b > 75 && b > r * 1.18 && b > g * 1.14) inferredBackdropType = "blue-screen";
    else if (luma >= 0.88 && span <= 28) inferredBackdropType = "white";
    else if (luma <= 0.14 && span <= 28) inferredBackdropType = "black";
    else inferredBackdropType = "solid";
  }

  return {
    hasPreExistingCutout,
    borderTransparentRatio,
    fringePalette,
    inferredBackdropType,
  };
}

/**
 * Refines an existing cutout alpha mask (`alpha/255`) by scrubbing semi-transparent
 * border fringes and stripping enclosed interior background pockets (including pure
 * chroma pockets or flat enclosed zones matching the inferred edge fringe palette).
 */
export function buildRefinedMaskFromExistingCutout(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  analysis: PreCutoutAlphaAnalysis,
  passLevel = 1
): Float32Array {
  const n = width * height;
  const mask = new Float32Array(n);
  const { fringePalette, inferredBackdropType } = analysis;
  const isScreen =
    inferredBackdropType === "green-screen" || inferredBackdropType === "blue-screen";
  const domBg = fringePalette[0] ?? [0, 0, 0];

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    let a = (rgba[p + 3] ?? 255) / 255;
    if (a <= 0.04) {
      mask[i] = 0;
      continue;
    }

    const r = rgba[p] ?? 0;
    const g = rgba[p + 1] ?? 0;
    const b = rgba[p + 2] ?? 0;

    // Knock down semi-transparent fringe pixels carrying confirmed backdrop color
    if (a < 0.82 && fringePalette.length > 0) {
      const bgDist = nearestPaletteRgb(r, g, b, fringePalette).dist;
      const isScreenPx =
        isScreen &&
        isConfirmedBackdropColor(
          r,
          g,
          b,
          domBg[0],
          domBg[1],
          domBg[2],
          inferredBackdropType,
          56
        );
      if (isScreenPx && a < 0.72) {
        a = 0;
      } else if (bgDist <= 46 + passLevel * 8 && a < 0.65) {
        a = 0;
      }
    }

    // Expose interior enclosed candidate pockets for color-aware verification:
    // - Always expose confirmed screen pockets (green/blue)
    // - Also expose enclosed opaque chromatic pixels matching a non-neutral exterior backdrop
    //   palette (leaving pure white/black interior highlights safe unless already semi-transparent)
    if (a >= 0.75) {
      if (
        isScreen &&
        isConfirmedBackdropColor(r, g, b, domBg[0], domBg[1], domBg[2], inferredBackdropType, 48)
      ) {
        a = 0.25;
      } else if (
        !isScreen &&
        fringePalette.length > 0 &&
        Math.max(domBg[0], domBg[1], domBg[2]) - Math.min(domBg[0], domBg[1], domBg[2]) > 28 &&
        nearestPaletteRgb(r, g, b, fringePalette).dist <= 32
      ) {
        a = 0.35;
      }
    }

    mask[i] = a;
  }

  return mask;
}

export interface BrushAutoRefineOptions {
  /** Per-pixel strength [0..255] painted by user to remove; optional on auto-only refine */
  brushRemoveMask?: Uint8Array;
  /** Analyze brushed pixels vs connected adjacent object surfaces before removing (default true) */
  analyzeBeforeRemove?: boolean;
  /** Optional RGB backup of pre-edit pixels for restoring accidentally brushed spots */
  originalRgba?: Uint8ClampedArray;
  /** Optional known backdrop color hint from initial segmentation */
  backdropHint?: {
    backdropType: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none";
    dominantBorderRgb?: [number, number, number];
  };
  passLevel?: number;
}

export interface BrushAutoRefineResult {
  rgba: Uint8ClampedArray;
  alphaUint8: Uint8Array;
  brushedRemovedPixels: number;
  protectedObjectPixels: number;
  autoRefinedPixels: number;
}

/**
 * Interactive + automatic post-cutout refinement operating strictly on an edited output:
 * 1) When `analyzeBeforeRemove` is enabled (default), inspects connected untouched object
 *    surfaces around the brush stroke vs. backdrop/pocket/rim candidates so accidental
 *    overlaps never delete necessary object parts while targeted background/pockets vanish.
 * 2) Learns backdrop/fringe colors from both removed pixels and semi-transparent rims.
 * 3) Auto-scans the entire image to strip remaining matching trapped pockets & halos cleanly.
 */
export function refineCutoutWithBrushAndAutoScan(
  currentRgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: BrushAutoRefineOptions = {}
): BrushAutoRefineResult {
  const n = width * height;
  if (n === 0) {
    return {
      rgba: new Uint8ClampedArray(0),
      alphaUint8: new Uint8Array(0),
      brushedRemovedPixels: 0,
      protectedObjectPixels: 0,
      autoRefinedPixels: 0,
    };
  }

  const brushMask = options.brushRemoveMask;
  const analyzeBeforeRemove = options.analyzeBeforeRemove !== false;
  const passLevel = Math.max(1, options.passLevel ?? 1);
  const preCutout = analyzePreCutoutAlpha(currentRgba, width, height);

  // Sample adjacent untouched solid object colors immediately outside the brush stroke
  // so analyzing mode protects connected foreground object parts overlapping the cursor
  const objBuckets = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  let minBx = width;
  let maxBx = -1;
  let minBy = height;
  let maxBy = -1;

  if (brushMask) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if ((brushMask[y * width + x] ?? 0) >= 96) {
          if (x < minBx) minBx = x;
          if (x > maxBx) maxBx = x;
          if (y < minBy) minBy = y;
          if (y > maxBy) maxBy = y;
        }
      }
    }
  }

  const hasBrushStroke = maxBx >= minBx && maxBy >= minBy;
  const pad = 12;
  const roiX0 = hasBrushStroke ? Math.max(0, minBx - pad) : 0;
  const roiX1 = hasBrushStroke ? Math.min(width - 1, maxBx + pad) : -1;
  const roiY0 = hasBrushStroke ? Math.max(0, minBy - pad) : 0;
  const roiY1 = hasBrushStroke ? Math.min(height - 1, maxBy + pad) : -1;

  if (brushMask && hasBrushStroke) {
    for (let y = roiY0; y <= roiY1; y++) {
      for (let x = roiX0; x <= roiX1; x++) {
        const idx = y * width + x;
        if ((brushMask[idx] ?? 0) >= 48) continue;
        const p = idx * 4;
        if ((currentRgba[p + 3] ?? 0) < 224) continue;
        const r = currentRgba[p] ?? 0;
        const g = currentRgba[p + 1] ?? 0;
        const b = currentRgba[p + 2] ?? 0;
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const entry = objBuckets.get(key);
        if (entry) {
          entry.count++;
          entry.sumR += r;
          entry.sumG += g;
          entry.sumB += b;
        } else {
          objBuckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
        }
      }
    }
  }

  const adjacentObjectPalette: Array<[number, number, number]> = Array.from(objBuckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map(
      (c): [number, number, number] => [
        Math.round(c.sumR / c.count),
        Math.round(c.sumG / c.count),
        Math.round(c.sumB / c.count),
      ]
    );

  // Build known backdrop context before evaluating individual brushed pixels
  const knownBgSeedPalette: Array<[number, number, number]> = [
    ...(options.backdropHint?.dominantBorderRgb ? [options.backdropHint.dominantBorderRgb] : []),
    ...preCutout.fringePalette,
  ];
  const prelimBackdrop =
    options.backdropHint && options.backdropHint.backdropType !== "none"
      ? options.backdropHint.backdropType
      : preCutout.inferredBackdropType;
  const prelimDomBg = knownBgSeedPalette[0] ?? [0, 0, 0];

  // Collect candidate background vs. protected-object decisions under the brush stroke
  const protectedObjectMask = new Uint8Array(n);
  const brushBuckets = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  let brushedRemovedPixels = 0;
  let protectedObjectPixels = 0;

  if (brushMask && hasBrushStroke) {
    if (analyzeBeforeRemove) {
      // Smooth object-surface continuation from untouched solid foreground around the ROI
      // into brushed pixels so connected object surfaces (not matching backdrop) are spared
      const roiW = roiX1 - roiX0 + 1;
      const roiH = roiY1 - roiY0 + 1;
      const visitedObj = new Uint8Array(roiW * roiH);
      const q = new Int32Array(roiW * roiH);
      let head = 0;
      let tail = 0;

      for (let y = roiY0; y <= roiY1; y++) {
        for (let x = roiX0; x <= roiX1; x++) {
          const idx = y * width + x;
          if ((brushMask[idx] ?? 0) >= 48) continue;
          const p = idx * 4;
          if ((currentRgba[p + 3] ?? 0) < 220) continue;
          const r = currentRgba[p] ?? 0;
          const g = currentRgba[p + 1] ?? 0;
          const b = currentRgba[p + 2] ?? 0;
          const isScreenBackdrop =
            (prelimBackdrop === "green-screen" || prelimBackdrop === "blue-screen") &&
            knownBgSeedPalette.length > 0 &&
            isConfirmedBackdropColor(
              r,
              g,
              b,
              prelimDomBg[0],
              prelimDomBg[1],
              prelimDomBg[2],
              prelimBackdrop,
              60
            );
          if (isScreenBackdrop) continue;

          const localIdx = (y - roiY0) * roiW + (x - roiX0);
          visitedObj[localIdx] = 1;
          q[tail++] = localIdx;
        }
      }

      while (head < tail) {
        const curLocal = q[head++]!;
        const lx = curLocal % roiW;
        const ly = (curLocal - lx) / roiW;
        const cx = roiX0 + lx;
        const cy = roiY0 + ly;
        const cp = (cy * width + cx) * 4;
        const cr = currentRgba[cp] ?? 0;
        const cg = currentRgba[cp + 1] ?? 0;
        const cb = currentRgba[cp + 2] ?? 0;

        const visitNeighbor = (nlx: number, nly: number) => {
          const nLocal = nly * roiW + nlx;
          if (visitedObj[nLocal]) return;
          const nx = roiX0 + nlx;
          const ny = roiY0 + nly;
          const nIdx = ny * width + nx;
          const bm = brushMask[nIdx] ?? 0;
          const np = nIdx * 4;
          const na = currentRgba[np + 3] ?? 0;
          if (na < 200) return;

          const nr = currentRgba[np] ?? 0;
          const ng = currentRgba[np + 1] ?? 0;
          const nb = currentRgba[np + 2] ?? 0;

          if (redmeanDistance(cr, cg, cb, nr, ng, nb) > 32) return;

          // Never protect pixels matching confirmed green/blue screen or clear known-backdrop colors
          const isConfirmedScreen =
            (prelimBackdrop === "green-screen" || prelimBackdrop === "blue-screen") &&
            knownBgSeedPalette.length > 0 &&
            isConfirmedBackdropColor(
              nr,
              ng,
              nb,
              prelimDomBg[0],
              prelimDomBg[1],
              prelimDomBg[2],
              prelimBackdrop,
              64
            );
          if (isConfirmedScreen) return;
          if (
            knownBgSeedPalette.length > 0 &&
            nearestPaletteRgb(nr, ng, nb, knownBgSeedPalette).dist <= 38
          ) {
            return;
          }

          if (
            adjacentObjectPalette.length > 0 &&
            nearestPaletteRgb(nr, ng, nb, adjacentObjectPalette).dist > 42
          ) {
            return;
          }

          visitedObj[nLocal] = 1;
          q[tail++] = nLocal;
          if (bm >= 48) {
            protectedObjectMask[nIdx] = 1;
          }
        };

        if (lx > 0) visitNeighbor(lx - 1, ly);
        if (lx + 1 < roiW) visitNeighbor(lx + 1, ly);
        if (ly > 0) visitNeighbor(lx, ly - 1);
        if (ly + 1 < roiH) visitNeighbor(lx, ly + 1);
      }
    }

    for (let y = roiY0; y <= roiY1; y++) {
      for (let x = roiX0; x <= roiX1; x++) {
        const i = y * width + x;
        const p = i * 4;
        const bm = brushMask[i] ?? 0;
        const a = currentRgba[p + 3] ?? 0;
        if (bm < 96 || a < 12) continue;

        if (analyzeBeforeRemove && protectedObjectMask[i]) {
          protectedObjectPixels++;
          continue;
        }

        brushedRemovedPixels++;
        const r = currentRgba[p] ?? 0;
        const g = currentRgba[p + 1] ?? 0;
        const b = currentRgba[p + 2] ?? 0;
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const entry = brushBuckets.get(key);
        if (entry) {
          entry.count++;
          entry.sumR += r;
          entry.sumG += g;
          entry.sumB += b;
        } else {
          brushBuckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
        }
      }
    }
  }

  const brushPalette: Array<[number, number, number]> = Array.from(brushBuckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
    .map(
      (c): [number, number, number] => [
        Math.round(c.sumR / c.count),
        Math.round(c.sumG / c.count),
        Math.round(c.sumB / c.count),
      ]
    );

  // Merge removed-background stroke samples, known backdrop hint, and existing semi-transparent rim colors
  const combinedPalette: Array<[number, number, number]> = [
    ...brushPalette,
    ...knownBgSeedPalette,
  ];

  // Fallback exterior perimeter palette if image was opaque (never cut yet)
  const effectivePalette =
    combinedPalette.length > 0
      ? combinedPalette
      : extractPerimeterBgPalette(currentRgba, width, height, 4);

  let effectiveBackdrop = prelimBackdrop;
  if (effectiveBackdrop === "none" && brushPalette.length > 0) {
    const [r, g, b] = brushPalette[0]!;
    if (g > 75 && g > r * 1.18 && g > b * 1.18) effectiveBackdrop = "green-screen";
    else if (b > 75 && b > r * 1.18 && b > g * 1.14) effectiveBackdrop = "blue-screen";
    else effectiveBackdrop = "solid";
  }

  const workingMask = new Float32Array(n);
  const probeMask = new Float32Array(n);
  const initialAlpha = new Float32Array(n);
  const domBg = effectivePalette[0] ?? [0, 0, 0];
  const isScreen =
    effectiveBackdrop === "green-screen" || effectiveBackdrop === "blue-screen";

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const baseA = (currentRgba[p + 3] ?? 255) / 255;
    initialAlpha[i] = baseA;

    const bm = brushMask ? (brushMask[i] ?? 0) / 255 : 0;
    const isProtected = analyzeBeforeRemove && protectedObjectMask[i] === 1;
    if (bm >= 0.5 && !isProtected) {
      workingMask[i] = 0;
      probeMask[i] = 0;
      continue;
    }

    let nextA = bm > 0 && !isProtected ? Math.max(0, baseA * (1 - bm)) : baseA;
    if (nextA <= 0.04) {
      workingMask[i] = 0;
      probeMask[i] = 0;
      continue;
    }

    const r = currentRgba[p] ?? 0;
    const g = currentRgba[p + 1] ?? 0;
    const b = currentRgba[p + 2] ?? 0;

    // 1. Auto-clean semi-transparent border fringes matching effective backdrop / brushed color
    if (nextA < 0.85 && effectivePalette.length > 0) {
      const bgDist = nearestPaletteRgb(r, g, b, effectivePalette).dist;
      const isConfirmedScreenPx =
        isScreen &&
        isConfirmedBackdropColor(r, g, b, domBg[0], domBg[1], domBg[2], effectiveBackdrop, 56);
      if (isConfirmedScreenPx && nextA < 0.78) {
        nextA = 0;
      } else if (bgDist <= 48 + passLevel * 8 && nextA < 0.7) {
        nextA = 0;
      }
    }

    workingMask[i] = nextA;

    // 2. Build non-destructive probe mask so opaque candidates matching brushPalette or
    // confirmed screen hue are ONLY cleared when confirmed as genuine enclosed pockets
    let probeA = nextA;
    if (nextA >= 0.75) {
      if (
        isScreen &&
        isConfirmedBackdropColor(r, g, b, domBg[0], domBg[1], domBg[2], effectiveBackdrop, 52)
      ) {
        probeA = 0.25;
      } else if (
        brushPalette.length > 0 &&
        nearestPaletteRgb(r, g, b, brushPalette).dist <= 40 + passLevel * 6
      ) {
        probeA = 0.28;
      }
    }
    probeMask[i] = probeA;
  }

  // Also scrub any semi-transparent pixels touching transparent exterior that lean strongly
  // toward backdrop/brushed palette instead of nearby opaque foreground
  const borderScrubbed = new Float32Array(workingMask);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const a = workingMask[idx] ?? 0;
      if (a <= 0.04 || a >= 0.8) continue;

      let touchesExterior = false;
      for (let dy = -2; dy <= 2 && !touchesExterior; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) {
          touchesExterior = true;
          break;
        }
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width || (workingMask[ny * width + nx] ?? 0) <= 0.06) {
            touchesExterior = true;
            break;
          }
        }
      }
      if (!touchesExterior) continue;

      const p = idx * 4;
      const r = currentRgba[p] ?? 0;
      const g = currentRgba[p + 1] ?? 0;
      const b = currentRgba[p + 2] ?? 0;

      // Locate nearest opaque foreground neighbor to compare optical similarity
      let fgR = r;
      let fgG = g;
      let fgB = b;
      let fgW = 0;
      for (let dy = -4; dy <= 4; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -4; dx <= 4; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const nIdx = ny * width + nx;
          const na = workingMask[nIdx] ?? 0;
          if (na >= 0.9) {
            const np = nIdx * 4;
            fgR = (fgW === 0 ? 0 : fgR) + (currentRgba[np] ?? 0);
            fgG = (fgW === 0 ? 0 : fgG) + (currentRgba[np + 1] ?? 0);
            fgB = (fgW === 0 ? 0 : fgB) + (currentRgba[np + 2] ?? 0);
            fgW++;
          }
        }
      }
      const bgDist = nearestPaletteRgb(r, g, b, effectivePalette).dist;
      const fgDist =
        fgW > 0
          ? redmeanDistance(r, g, b, fgR / fgW, fgG / fgW, fgB / fgW)
          : Number.POSITIVE_INFINITY;

      if (bgDist <= 68 && fgDist > Math.max(bgDist * 1.24, bgDist + 10)) {
        borderScrubbed[idx] = 0;
        probeMask[idx] = 0;
      } else if (fgW > 0) {
        const bgRgb = nearestPaletteRgb(r, g, b, effectivePalette).rgb;
        const tOpt = computeOpticalForegroundFraction(r, g, b, bgRgb, [
          fgR / fgW,
          fgG / fgW,
          fgB / fgW,
        ]);
        if (tOpt !== null && tOpt <= 0.16 && a < 0.72) {
          borderScrubbed[idx] = 0;
          probeMask[idx] = 0;
        }
      }
    }
  }

  // Scan enclosed pockets cleanly on probeMask; commit zeroed holes ONLY when confirmed
  const pocketProbed = cleanInteriorPocketsColorAware(
    probeMask,
    currentRgba,
    width,
    height,
    effectivePalette,
    {
      pocketThreshold: Math.min(0.92, 0.78 + (passLevel - 1) * 0.05),
      maxFillHolePixels: Math.max(16, Math.floor(n * 0.0012)),
      backdropType: effectiveBackdrop,
      dominantBgRgb: domBg,
      aggressive: true,
    }
  );

  const pocketCleaned = new Float32Array(borderScrubbed);
  for (let i = 0; i < n; i++) {
    if ((pocketProbed[i] ?? 1) <= 0.05) {
      pocketCleaned[i] = 0;
    }
  }

  // Compose refined output RGBA with luminance-safe edge spill decontamination
  const outRgba = new Uint8ClampedArray(n * 4);
  const alphaUint8 = new Uint8Array(n);
  let autoRefinedPixels = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const nextA = Math.max(0, Math.min(1, pocketCleaned[idx] ?? 0));
      const aByte = Math.round(nextA * 255);
      alphaUint8[idx] = aByte;

      const hadBrush = (brushMask?.[idx] ?? 0) >= 96;
      if (!hadBrush && Math.abs((initialAlpha[idx] ?? 0) - nextA) >= 0.08) {
        autoRefinedPixels++;
      }

      if (aByte === 0) {
        outRgba[p] = 0;
        outRgba[p + 1] = 0;
        outRgba[p + 2] = 0;
        outRgba[p + 3] = 0;
        continue;
      }

      let r = currentRgba[p] ?? 0;
      let g = currentRgba[p + 1] ?? 0;
      let b = currentRgba[p + 2] ?? 0;

      // Edge-only spill suppression on remaining anti-aliased boundary pixels
      if (nextA < 0.9) {
        if (effectiveBackdrop === "green-screen") {
          const limit = Math.max(r, b) * 1.03 + (r + b) * 0.02;
          if (g > limit) {
            const delta = g - limit;
            r = Math.min(255, Math.round(r + delta * 0.14));
            g = Math.max(0, Math.round(limit));
            b = Math.min(255, Math.round(b + delta * 0.1));
          }
        } else if (effectiveBackdrop === "blue-screen") {
          const limit = Math.max(r, g) * 1.03 + (r + g) * 0.02;
          if (b > limit) {
            const delta = b - limit;
            r = Math.min(255, Math.round(r + delta * 0.12));
            g = Math.min(255, Math.round(g + delta * 0.12));
            b = Math.max(0, Math.round(limit));
          }
        } else if (nextA < 0.72) {
          // Mild foreground pull on non-screen boundary pixels to purge tinted fringes
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let cnt = 0;
          for (let dy = -2; dy <= 2; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            for (let dx = -2; dx <= 2; dx++) {
              const nx = x + dx;
              if (nx < 0 || nx >= width) continue;
              const ni = ny * width + nx;
              if ((pocketCleaned[ni] ?? 0) >= 0.9) {
                const np = ni * 4;
                sumR += currentRgba[np] ?? 0;
                sumG += currentRgba[np + 1] ?? 0;
                sumB += currentRgba[np + 2] ?? 0;
                cnt++;
              }
            }
          }
          if (cnt > 0) {
            const pull = Math.min(0.65, (0.72 - nextA) * 0.9);
            r = Math.round(r * (1 - pull) + (sumR / cnt) * pull);
            g = Math.round(g * (1 - pull) + (sumG / cnt) * pull);
            b = Math.round(b * (1 - pull) + (sumB / cnt) * pull);
          }
        }
      }

      outRgba[p] = r;
      outRgba[p + 1] = g;
      outRgba[p + 2] = b;
      outRgba[p + 3] = aByte;
    }
  }

  return {
    rgba: outRgba,
    alphaUint8,
    brushedRemovedPixels,
    protectedObjectPixels,
    autoRefinedPixels,
  };
}

export interface SmartRestoreOptions {
  /** Un-erased original source RGBA pixels */
  originalRgba: Uint8ClampedArray;
  /** User-painted stroke mask [0..255] marking missing body region to recover */
  restoreBrushMask: Uint8Array;
  /** Optional known backdrop metadata from initial pass */
  backdropHint?: {
    backdropType: "green-screen" | "blue-screen" | "white" | "black" | "solid" | "none";
    dominantBorderRgb?: [number, number, number];
  };
}

export interface SmartRestoreResult {
  rgba: Uint8ClampedArray;
  alphaUint8: Uint8Array;
  brushedRestoredPixels: number;
  smartExpandedPixels: number;
}

/**
 * Dynamic object-aware restoration from original unedited pixels:
 * - Reads erased/missing foreground pixels under the user's brush from `originalRgba`
 *   while rejecting confirmed backdrop screen colors.
 * - Dynamically expands across connected object surfaces & missed tiny adjacent details
 *   matching the brushed body tone / local continuous shading without restoring backdrop.
 */
export function smartRestoreFromOriginalWithBrush(
  currentRgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: SmartRestoreOptions
): SmartRestoreResult {
  const n = width * height;
  const { originalRgba, restoreBrushMask, backdropHint } = options;
  if (n === 0 || originalRgba.length < n * 4) {
    const alpha = new Uint8Array(n);
    for (let i = 0; i < n; i++) alpha[i] = currentRgba[i * 4 + 3] ?? 0;
    return {
      rgba: new Uint8ClampedArray(currentRgba),
      alphaUint8: alpha,
      brushedRestoredPixels: 0,
      smartExpandedPixels: 0,
    };
  }

  const origPerimeter = extractPerimeterBgPalette(originalRgba, width, height, 4);
  const preCutout = analyzePreCutoutAlpha(currentRgba, width, height);
  const exteriorPalette: Array<[number, number, number]> = [
    ...(backdropHint?.dominantBorderRgb ? [backdropHint.dominantBorderRgb] : []),
    ...origPerimeter,
    ...preCutout.fringePalette,
  ];
  const domBg = exteriorPalette[0] ?? [0, 0, 0];

  let effectiveBackdrop = backdropHint?.backdropType ?? preCutout.inferredBackdropType;
  if (effectiveBackdrop === "none" && exteriorPalette.length > 0) {
    const [br, bg, bb] = domBg;
    const lum = (0.299 * br + 0.587 * bg + 0.114 * bb) / 255;
    const span = Math.max(br, bg, bb) - Math.min(br, bg, bb);
    if (bg > 75 && bg > br * 1.2 && bg > bb * 1.2) effectiveBackdrop = "green-screen";
    else if (bb > 75 && bb > br * 1.2 && bb > bg * 1.15) effectiveBackdrop = "blue-screen";
    else if (lum >= 0.88 && span <= 28) effectiveBackdrop = "white";
    else if (lum <= 0.14 && span <= 28) effectiveBackdrop = "black";
    else effectiveBackdrop = "solid";
  }

  const isScreen =
    effectiveBackdrop === "green-screen" || effectiveBackdrop === "blue-screen";
  const isBackdropOriginalPx = (r: number, g: number, b: number, origA: number): boolean => {
    if (origA <= 10) return true;
    if (isScreen) {
      return isConfirmedBackdropColor(
        r,
        g,
        b,
        domBg[0],
        domBg[1],
        domBg[2],
        effectiveBackdrop,
        58
      );
    }
    return nearestPaletteRgb(r, g, b, exteriorPalette).dist <= 38;
  };

  // 1. Collect valid non-backdrop foreground seeds & brush ROI bounds
  const seedBuckets = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  const seedIndices: number[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if ((restoreBrushMask[idx] ?? 0) < 96) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const p = idx * 4;
      const r = originalRgba[p] ?? 0;
      const g = originalRgba[p + 1] ?? 0;
      const b = originalRgba[p + 2] ?? 0;
      const oa = originalRgba[p + 3] ?? 255;
      if (isBackdropOriginalPx(r, g, b, oa)) continue;

      seedIndices.push(idx);
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const entry = seedBuckets.get(key);
      if (entry) {
        entry.count++;
        entry.sumR += r;
        entry.sumG += g;
        entry.sumB += b;
      } else {
        seedBuckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
      }
    }
  }

  const nextMask = new Float32Array(n);
  const curMask = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = (currentRgba[i * 4 + 3] ?? 0) / 255;
    nextMask[i] = a;
    curMask[i] = a;
  }

  const seedPalette: Array<[number, number, number]> = Array.from(seedBuckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map(
      (c): [number, number, number] => [
        Math.round(c.sumR / c.count),
        Math.round(c.sumG / c.count),
        Math.round(c.sumB / c.count),
      ]
    );

  let brushedRestoredPixels = 0;
  let smartExpandedPixels = 0;
  const restoredFlag = new Uint8Array(n);

  if (seedIndices.length > 0 && maxX >= minX && maxY >= minY) {
    const pad = Math.max(24, Math.round(Math.max(width, height) * 0.16));
    const roiX0 = Math.max(0, minX - pad);
    const roiX1 = Math.min(width - 1, maxX + pad);
    const roiY0 = Math.max(0, minY - pad);
    const roiY1 = Math.min(height - 1, maxY + pad);

    const visited = new Uint8Array(n);
    const queue = new Int32Array(n);
    let head = 0;
    let tail = 0;

    for (const sIdx of seedIndices) {
      if ((curMask[sIdx] ?? 0) < 0.98) {
        brushedRestoredPixels++;
      }
      nextMask[sIdx] = 1;
      restoredFlag[sIdx] = 1;
      visited[sIdx] = 1;
      queue[tail++] = sIdx;
    }

    // Also include neighboring opaque object border pixels touching the brush ROI
    // so restoration seamlessly bridges narrow gaps back to the existing body
    for (let y = Math.max(roiY0, minY - 4); y <= Math.min(roiY1, maxY + 4); y++) {
      for (let x = Math.max(roiX0, minX - 4); x <= Math.min(roiX1, maxX + 4); x++) {
        const idx = y * width + x;
        if (!visited[idx] && (curMask[idx] ?? 0) >= 0.92) {
          visited[idx] = 1;
          queue[tail++] = idx;
        }
      }
    }

    while (head < tail) {
      const cur = queue[head++]!;
      const cx = cur % width;
      const cy = (cur - cx) / width;
      const cp = cur * 4;
      const cr = originalRgba[cp] ?? 0;
      const cg = originalRgba[cp + 1] ?? 0;
      const cb = originalRgba[cp + 2] ?? 0;

      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < roiY0 || ny > roiY1) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = cx + dx;
          if (nx < roiX0 || nx > roiX1) continue;
          const nb = ny * width + nx;
          if (visited[nb]) continue;

          // Only expand into erased or semi-transparent pixels needing recovery
          if ((nextMask[nb] ?? 0) >= 0.96) continue;

          const np = nb * 4;
          const nr = originalRgba[np] ?? 0;
          const ng = originalRgba[np + 1] ?? 0;
          const nbB = originalRgba[np + 2] ?? 0;
          const nOrigA = originalRgba[np + 3] ?? 255;

          if (isBackdropOriginalPx(nr, ng, nbB, nOrigA)) continue;

          const seedDist = nearestPaletteRgb(nr, ng, nbB, seedPalette).dist;
          const bgDist = nearestPaletteRgb(nr, ng, nbB, exteriorPalette).dist;
          const stepDist = redmeanDistance(nr, ng, nbB, cr, cg, cb);

          const matchesSurface =
            seedDist <= 64 && (isScreen ? bgDist >= 42 : bgDist > Math.max(seedDist * 1.1, 44));
          const continuousShading = stepDist <= 28 && bgDist >= 52;

          if (matchesSurface || continuousShading) {
            visited[nb] = 1;
            nextMask[nb] = 1;
            restoredFlag[nb] = 1;
            smartExpandedPixels++;
            queue[tail++] = nb;
          }
        }
      }
    }

    // Recover tiny unselected 1-4px foreground pinholes surrounded by restored/object pixels
    const holeClosed = fillSmallInteriorHoles(
      nextMask,
      width,
      height,
      0.5,
      Math.max(24, Math.floor(n * 0.0012))
    );
    for (let i = 0; i < n; i++) {
      if ((nextMask[i] ?? 0) < 0.5 && (holeClosed[i] ?? 0) >= 0.95) {
        const p = i * 4;
        const r = originalRgba[p] ?? 0;
        const g = originalRgba[p + 1] ?? 0;
        const b = originalRgba[p + 2] ?? 0;
        const oa = originalRgba[p + 3] ?? 255;
        if (!isBackdropOriginalPx(r, g, b, oa)) {
          nextMask[i] = 1;
          restoredFlag[i] = 1;
          smartExpandedPixels++;
        }
      }
    }
  }

  // Composite recovered pixels cleanly from originalRgba (with luminance-safe 1px outer despill)
  const outRgba = new Uint8ClampedArray(n * 4);
  const alphaUint8 = new Uint8Array(n);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = idx * 4;
      const a = Math.max(0, Math.min(1, nextMask[idx] ?? 0));
      const aByte = Math.round(a * 255);
      alphaUint8[idx] = aByte;

      if (aByte === 0) {
        outRgba[p] = 0;
        outRgba[p + 1] = 0;
        outRgba[p + 2] = 0;
        outRgba[p + 3] = 0;
        continue;
      }

      if (restoredFlag[idx]) {
        let r = originalRgba[p] ?? 0;
        let g = originalRgba[p + 1] ?? 0;
        let b = originalRgba[p + 2] ?? 0;

        // Apply gentle despill ONLY if this restored boundary pixel touches transparent exterior
        if (isScreen) {
          let touchesBg = false;
          for (let dy = -1; dy <= 1 && !touchesBg; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= height) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              if (nx >= 0 && nx < width && (nextMask[ny * width + nx] ?? 0) <= 0.1) {
                touchesBg = true;
                break;
              }
            }
          }
          if (touchesBg) {
            if (effectiveBackdrop === "green-screen") {
              const limit = Math.max(r, b) * 1.04 + (r + b) * 0.03;
              if (g > limit) {
                const delta = g - limit;
                r = Math.min(255, Math.round(r + delta * 0.14));
                g = Math.max(0, Math.round(limit));
                b = Math.min(255, Math.round(b + delta * 0.1));
              }
            } else {
              const limit = Math.max(r, g) * 1.04 + (r + g) * 0.03;
              if (b > limit) {
                const delta = b - limit;
                r = Math.min(255, Math.round(r + delta * 0.12));
                g = Math.min(255, Math.round(g + delta * 0.12));
                b = Math.max(0, Math.round(limit));
              }
            }
          }
        }

        outRgba[p] = r;
        outRgba[p + 1] = g;
        outRgba[p + 2] = b;
        outRgba[p + 3] = aByte;
      } else {
        outRgba[p] = currentRgba[p] ?? 0;
        outRgba[p + 1] = currentRgba[p + 1] ?? 0;
        outRgba[p + 2] = currentRgba[p + 2] ?? 0;
        outRgba[p + 3] = aByte;
      }
    }
  }

  return {
    rgba: outRgba,
    alphaUint8,
    brushedRestoredPixels,
    smartExpandedPixels,
  };
}
