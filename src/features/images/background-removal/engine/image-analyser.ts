import { detectFineDetailBackdropScene } from "@/lib/background-removal/maskMath";
import type {
  BackdropHint,
  ImageAnalysisCharacteristics,
  SubjectCategory,
  UniformBackdropType,
} from "../types/background-removal";

const SAMPLE_MAX_DIM = 96;

function colorDistNorm(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = (r1 - r2) / 255;
  const dg = (g1 - g2) / 255;
  const db = (b1 - b2) / 255;
  // Weighted perceptual RGB distance normalized ~[0..1]
  return Math.sqrt(0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db);
}

function classifyBackdrop(
  borderUniformity: number,
  rgb: [number, number, number]
): UniformBackdropType {
  if (borderUniformity < 0.84) return "none";
  const [r, g, b] = rgb;
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (luma >= 0.88 && Math.max(r, g, b) - Math.min(r, g, b) <= 28) return "white";
  if (luma <= 0.13 && Math.max(r, g, b) - Math.min(r, g, b) <= 28) return "black";
  if (g > 110 && g > r * 1.28 && g > b * 1.28) return "green-screen";
  if (b > 110 && b > r * 1.28 && b > g * 1.18) return "blue-screen";
  return "solid";
}

function isLikelySkinRgb(r: number, g: number, b: number): boolean {
  return (
    r > 85 &&
    g > 40 &&
    b > 20 &&
    r > g &&
    r > b &&
    Math.abs(r - g) > 12 &&
    r - b > 18 &&
    Math.max(r, g, b) - Math.min(r, g, b) > 18
  );
}

/**
 * Extracts fast image heuristics (in <5 ms on a downsampled grid) to guide
 * automatic model routing and matte refinement without user input.
 */
export function analyseImageCharacteristics(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  backdropHint?: BackdropHint
): ImageAnalysisCharacteristics {
  const scale = Math.min(1, SAMPLE_MAX_DIM / Math.max(1, width, height));
  const sw = Math.max(8, Math.round(width * scale));
  const sh = Math.max(8, Math.round(height * scale));

  // Downsample into small working RGB buffer
  const sample = new Uint8Array(sw * sh * 3);
  for (let sy = 0; sy < sh; sy++) {
    const oy = Math.min(height - 1, Math.floor(((sy + 0.5) / sh) * height));
    for (let sx = 0; sx < sw; sx++) {
      const ox = Math.min(width - 1, Math.floor(((sx + 0.5) / sw) * width));
      const si = (oy * width + ox) * 4;
      const di = (sy * sw + sx) * 3;
      sample[di] = rgba[si] ?? 0;
      sample[di + 1] = rgba[si + 1] ?? 0;
      sample[di + 2] = rgba[si + 2] ?? 0;
    }
  }

  // Border statistics (outer ~6% perimeter)
  const borderIndices: number[] = [];
  const marginX = Math.max(1, Math.floor(sw * 0.06));
  const marginY = Math.max(1, Math.floor(sh * 0.06));

  let brSum = 0;
  let bgSum = 0;
  let bbSum = 0;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (x < marginX || x >= sw - marginX || y < marginY || y >= sh - marginY) {
        const idx = (y * sw + x) * 3;
        borderIndices.push(idx);
        brSum += sample[idx]!;
        bgSum += sample[idx + 1]!;
        bbSum += sample[idx + 2]!;
      }
    }
  }
  const bCount = Math.max(1, borderIndices.length);
  const rawDomR = Math.round(brSum / bCount);
  const rawDomG = Math.round(bgSum / bCount);
  const rawDomB = Math.round(bbSum / bCount);

  // Robust modal perimeter cluster so subjects touching one crop border don't skew backdrop color
  const buckets = new Map<
    number,
    { count: number; sumR: number; sumG: number; sumB: number }
  >();
  for (const idx of borderIndices) {
    const r = sample[idx]!;
    const g = sample[idx + 1]!;
    const b = sample[idx + 2]!;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.sumR += r;
      existing.sumG += g;
      existing.sumB += b;
    } else {
      buckets.set(key, { count: 1, sumR: r, sumG: g, sumB: b });
    }
  }
  let bestBucket = { count: 0, sumR: rawDomR, sumG: rawDomG, sumB: rawDomB };
  for (const entry of buckets.values()) {
    if (entry.count > bestBucket.count) bestBucket = entry;
  }
  const seedR = Math.round(bestBucket.sumR / Math.max(1, bestBucket.count));
  const seedG = Math.round(bestBucket.sumG / Math.max(1, bestBucket.count));
  const seedB = Math.round(bestBucket.sumB / Math.max(1, bestBucket.count));

  let inlierCount = 0;
  let inR = 0;
  let inG = 0;
  let inB = 0;
  for (const idx of borderIndices) {
    const r = sample[idx]!;
    const g = sample[idx + 1]!;
    const b = sample[idx + 2]!;
    if (colorDistNorm(r, g, b, seedR, seedG, seedB) <= 0.14) {
      inlierCount += 1;
      inR += r;
      inG += g;
      inB += b;
    }
  }

  const borderInlierRatio = inlierCount / bCount;
  const clusterR = inlierCount > 0 ? Math.round(inR / inlierCount) : rawDomR;
  const clusterG = inlierCount > 0 ? Math.round(inG / inlierCount) : rawDomG;
  const clusterB = inlierCount > 0 ? Math.round(inB / inlierCount) : rawDomB;

  let inlierDevSum = 0;
  for (const idx of borderIndices) {
    const r = sample[idx]!;
    const g = sample[idx + 1]!;
    const b = sample[idx + 2]!;
    const d = colorDistNorm(r, g, b, clusterR, clusterG, clusterB);
    if (d <= 0.14) inlierDevSum += d;
  }
  const borderInlierUniformity =
    inlierCount > 0
      ? Math.max(0, Math.min(1, 1 - (inlierDevSum / inlierCount) * 4.5))
      : 0;

  let borderDeviationSum = 0;
  for (const idx of borderIndices) {
    borderDeviationSum += colorDistNorm(
      sample[idx]!,
      sample[idx + 1]!,
      sample[idx + 2]!,
      rawDomR,
      rawDomG,
      rawDomB
    );
  }
  const meanBorderDev = borderDeviationSum / bCount;
  const borderUniformity = Math.max(0, Math.min(1, 1 - meanBorderDev * 4.5));

  // Saturated chroma screens (green/blue) remain unmistakable even when an edge-grazed
  // cropped foreground covers 50%+ of the bottom/side borders (e.g. sprite frames).
  const isClusterChromaScreen =
    (clusterG > 70 && clusterG > clusterR * 1.22 && clusterG > clusterB * 1.22) ||
    (clusterB > 70 && clusterB > clusterR * 1.22 && clusterB > clusterG * 1.16);
  const useClusterBackdrop =
    (borderInlierRatio >= 0.72 && borderInlierUniformity >= 0.84) ||
    (isClusterChromaScreen && borderInlierRatio >= 0.22 && borderInlierUniformity >= 0.86);

  let domR = useClusterBackdrop ? clusterR : rawDomR;
  let domG = useClusterBackdrop ? clusterG : rawDomG;
  let domB = useClusterBackdrop ? clusterB : rawDomB;
  let backdropType = classifyBackdrop(
    useClusterBackdrop ? Math.max(borderUniformity, borderInlierUniformity * 0.96) : borderUniformity,
    [domR, domG, domB]
  );

  // If caller supplied clip-level consensus (e.g. Auto Sprite Sheet video clip)
  // and this specific frame has heavy edge grazing, retain the clip's verified screen color.
  if (backdropType === "none" && backdropHint && backdropHint.backdropType !== "none") {
    backdropType = backdropHint.backdropType;
    [domR, domG, domB] = backdropHint.dominantBorderRgb;
  }

  // Center vs border stats, gradients, saturation, flat regions, and skin-tone presence
  let satSum = 0;
  let gradSum = 0;
  let flatCount = 0;
  let centerContrastSum = 0;
  let centerPixels = 0;
  let skinPixels = 0;
  let upperCenterPixels = 0;

  const cx0 = Math.floor(sw * 0.22);
  const cx1 = Math.ceil(sw * 0.78);
  const cy0 = Math.floor(sh * 0.16);
  const cy1 = Math.ceil(sh * 0.84);
  const headY1 = Math.ceil(sh * 0.62);

  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const idx = (y * sw + x) * 3;
      const r = sample[idx]!;
      const g = sample[idx + 1]!;
      const b = sample[idx + 2]!;

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      satSum += maxC > 0 ? (maxC - minC) / maxC : 0;

      const right = idx + 3;
      const down = idx + sw * 3;
      const gx =
        Math.abs(r - sample[right]!) +
        Math.abs(g - sample[right + 1]!) +
        Math.abs(b - sample[right + 2]!);
      const gy =
        Math.abs(r - sample[down]!) +
        Math.abs(g - sample[down + 1]!) +
        Math.abs(b - sample[down + 2]!);
      const grad = (gx + gy) / (2 * 3 * 255);
      gradSum += grad;
      if (grad < 0.015) flatCount++;

      if (x >= cx0 && x <= cx1 && y >= cy0 && y <= cy1) {
        centerPixels++;
        centerContrastSum += colorDistNorm(r, g, b, domR, domG, domB);
        if (y <= headY1) {
          upperCenterPixels++;
          if (isLikelySkinRgb(r, g, b)) skinPixels++;
        }
      }
    }
  }

  const innerCount = Math.max(1, (sw - 2) * (sh - 2));
  const saturationMean = satSum / innerCount;
  const edgeDensity = Math.min(1, (gradSum / innerCount) * 8);
  const flatRegionRatio = flatCount / innerCount;
  const fgBgSeparation =
    centerPixels > 0 ? Math.min(1, centerContrastSum / centerPixels) : 0;
  const skinToneRatio = upperCenterPixels > 0 ? skinPixels / upperCenterPixels : 0;
  const centerSaliency = Math.min(1, fgBgSeparation * 1.4 + edgeDensity * 0.4);

  const aspectRatio = width / Math.max(1, height);
  const megapixels = (width * height) / 1_000_000;

  // Conservative heuristic classification for routing & matte strategy selection
  let suspectedCategory: SubjectCategory = "complex-scene";
  if (flatRegionRatio >= 0.72 && saturationMean >= 0.24 && edgeDensity <= 0.55) {
    suspectedCategory = "cartoon-illustration";
  } else if (skinToneRatio >= 0.14 && aspectRatio >= 0.5 && aspectRatio <= 1.65) {
    suspectedCategory = aspectRatio < 0.75 ? "full-body-human" : "human-portrait";
  } else if (backdropType !== "none" && borderUniformity >= 0.88) {
    suspectedCategory = aspectRatio > 0.75 ? "product-object" : "uniform-backdrop";
  } else if (fgBgSeparation >= 0.18 && edgeDensity <= 0.45) {
    suspectedCategory = "product-object";
  }

  const fineDetailReport = detectFineDetailBackdropScene(rgba, width, height);

  return {
    width,
    height,
    aspectRatio,
    megapixels,
    borderUniformity,
    borderInlierRatio,
    borderInlierUniformity,
    dominantBorderRgb: [domR, domG, domB],
    backdropType,
    fgBgSeparation,
    edgeDensity,
    flatRegionRatio,
    saturationMean,
    skinToneRatio,
    centerSaliency,
    hasFineDetailSubject: fineDetailReport.isFineDetailScene,
    suspectedCategory,
  };
}
