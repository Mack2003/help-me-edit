import type {
  ImageAnalysisCharacteristics,
  MatteQualityMetrics,
} from "../types/background-removal";

/**
 * Evaluates generated foreground alpha mask quality without user intervention.
 * Specifically guards against empty/full masks, border leakage on uniform backdrops,
 * fragmented specks, and corrupted hollow-interior + halo-ring failures (e.g., WebGPU shader bugs).
 */
export function assessMatteQuality(
  mask: Float32Array,
  width: number,
  height: number,
  analysis: ImageAnalysisCharacteristics,
  componentCount: number
): MatteQualityMetrics {
  const n = width * height;
  let fgPixels = 0;
  let coreOpaque = 0;
  let semiEdge = 0;

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  let borderTotal = 0;
  let borderLeak = 0;
  const bMarginX = Math.max(2, Math.floor(width * 0.03));
  const bMarginY = Math.max(2, Math.floor(height * 0.03));

  for (let y = 0; y < height; y++) {
    const isBorderY = y < bMarginY || y >= height - bMarginY;
    for (let x = 0; x < width; x++) {
      const v = mask[y * width + x] ?? 0;
      if (v >= 0.5) {
        fgPixels++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      if (v >= 0.85) coreOpaque++;
      else if (v >= 0.15) semiEdge++;

      if (isBorderY || x < bMarginX || x >= width - bMarginX) {
        borderTotal++;
        if (v >= 0.55) borderLeak++;
      }
    }
  }

  const foregroundRatio = fgPixels / Math.max(1, n);
  const borderLeakageRatio = borderTotal > 0 ? borderLeak / borderTotal : 0;

  // Check central interior core of predicted bounding box (catches erased faces / hollow interiors)
  let interiorHoleRatio = 0;
  if (maxX > minX + 12 && maxY > minY + 12) {
    const boxW = maxX - minX;
    const boxH = maxY - minY;
    const ix0 = Math.floor(minX + boxW * 0.28);
    const ix1 = Math.ceil(maxX - boxW * 0.28);
    const iy0 = Math.floor(minY + boxH * 0.28);
    const iy1 = Math.ceil(maxY - boxH * 0.28);
    let innerTotal = 0;
    let innerTransparent = 0;
    for (let y = iy0; y < iy1; y += 2) {
      for (let x = ix0; x < ix1; x += 2) {
        innerTotal++;
        if ((mask[y * width + x] ?? 0) < 0.25) innerTransparent++;
      }
    }
    interiorHoleRatio = innerTotal > 0 ? innerTransparent / innerTotal : 0;
  }

  // Halo-ring anomaly: huge semi-transparent edge fringe compared to tiny solid core
  const haloAnomalyScore =
    coreOpaque + semiEdge > 0 ? Math.min(1, semiEdge / Math.max(1, coreOpaque * 1.4)) : 1;

  const isFineDetail = Boolean(analysis.hasFineDetailSubject);
  const warnings: string[] = [];
  let score = 100;
  const minFgRatio = isFineDetail ? 0.002 : 0.008;

  if (foregroundRatio < minFgRatio) {
    score -= 65;
    warnings.push("Detected almost no foreground subject.");
  } else if (foregroundRatio > 0.985) {
    score -= 55;
    warnings.push("Almost entire frame remained opaque; background may not have separated.");
  }

  if (analysis.borderUniformity >= 0.88 && borderLeakageRatio > 0.35) {
    score -= Math.min(40, Math.round(borderLeakageRatio * 55));
    warnings.push("Residual background pixels detected near image perimeter.");
  }

  if (!isFineDetail && interiorHoleRatio > 0.45) {
    score -= Math.min(55, Math.round(interiorHoleRatio * 70));
    warnings.push("Hollow interior anomaly detected inside primary subject bounding box.");
  }

  if (haloAnomalyScore > 0.85) {
    score -= 40;
    warnings.push("Excessive halo ring anomaly relative to solid foreground mass.");
  }

  if (!isFineDetail && componentCount > 12) {
    score -= Math.min(20, (componentCount - 12) * 2);
    warnings.push("High foreground fragmentation detected.");
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  const passed =
    clampedScore >= 58 &&
    foregroundRatio >= minFgRatio &&
    foregroundRatio <= 0.985 &&
    (isFineDetail || interiorHoleRatio <= 0.55);

  return {
    score: clampedScore,
    foregroundRatio,
    borderLeakageRatio,
    interiorHoleRatio,
    haloAnomalyScore,
    componentCount,
    passed,
    warnings,
  };
}
