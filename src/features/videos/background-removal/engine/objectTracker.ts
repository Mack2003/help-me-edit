import type { FrameTrackingState, VideoProcessingPreference } from "../types/videoBg";

export interface TrackingStepResult {
  warpedMask: Float32Array;
  bbox: { x: number; y: number; width: number; height: number } | null;
  needsKeyframe: boolean;
  motionDelta: number;
  displacementPx: number;
  shapeMismatchRatio: number;
}

function computeMaskBbox(
  mask: Float32Array,
  width: number,
  height: number
): { x: number; y: number; width: number; height: number } | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((mask[y * width + x] ?? 0) >= 0.45) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

/**
 * Estimates dominant foreground displacement (dx, dy) via coarse-to-fine block SAD
 * over a ±32px window, prunes trailing pixels where the current frame diverges cleanly
 * from the shifted foreground appearance (preventing ghost trails behind moving subjects),
 * and signals immediate keyframe refresh whenever non-rigid shape deformation occurs.
 */
export function trackMaskAcrossFrames(
  prevLuma: Float32Array,
  currLuma: Float32Array,
  prevMask: Float32Array,
  width: number,
  height: number,
  state: FrameTrackingState,
  preference: VideoProcessingPreference,
  prevRgba?: Uint8ClampedArray | null,
  currRgba?: Uint8ClampedArray | null
): TrackingStepResult {
  const keyframeInterval =
    preference === "high-quality" ? 1 : preference === "fast" ? 6 : 3;

  const bbox = state.prevBbox ?? computeMaskBbox(prevMask, width, height);
  if (!bbox) {
    return {
      warpedMask: new Float32Array(prevMask),
      bbox: null,
      needsKeyframe: true,
      motionDelta: 1,
      displacementPx: 0,
      shapeMismatchRatio: 1,
    };
  }

  const stride = Math.max(2, Math.round(Math.max(bbox.width, bbox.height) / 36));
  const searchRadius = Math.min(36, Math.max(18, Math.round(Math.max(width, height) * 0.08)));
  let bestDx = 0;
  let bestDy = 0;

  const evaluateShift = (dx: number, dy: number): number => {
    let err = 0;
    let count = 0;
    const x1 = bbox.x + bbox.width;
    const y1 = bbox.y + bbox.height;
    for (let y = bbox.y; y < y1; y += stride) {
      const ny = y + dy;
      if (ny < 0 || ny >= height) continue;
      for (let x = bbox.x; x < x1; x += stride) {
        const idx = y * width + x;
        if ((prevMask[idx] ?? 0) < 0.35) continue;
        const nx = x + dx;
        if (nx < 0 || nx >= width) continue;
        err += Math.abs((prevLuma[idx] ?? 0) - (currLuma[ny * width + nx] ?? 0));
        count++;
      }
    }
    return count > 0 ? err / count : Infinity;
  };

  const zeroSad = evaluateShift(0, 0);
  let bestSad = zeroSad;

  for (let dy = -searchRadius; dy <= searchRadius; dy += 4) {
    for (let dx = -searchRadius; dx <= searchRadius; dx += 4) {
      const sad = evaluateShift(dx, dy);
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  const cx = bestDx;
  const cy = bestDy;
  for (let dy = cy - 3; dy <= cy + 3; dy++) {
    for (let dx = cx - 3; dx <= cx + 3; dx++) {
      const sad = evaluateShift(dx, dy);
      if (sad < bestSad) {
        bestSad = sad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  const totalPixels = width * height;
  const warped = new Float32Array(totalPixels);
  let warpedFgCount = 0;
  let mismatchCount = 0;

  const hasRgbBuffers =
    Boolean(prevRgba) &&
    Boolean(currRgba) &&
    prevRgba!.length === totalPixels * 4 &&
    currRgba!.length === totalPixels * 4;

  for (let y = 0; y < height; y++) {
    const sy = y - bestDy;
    if (sy < 0 || sy >= height) continue;
    for (let x = 0; x < width; x++) {
      const sx = x - bestDx;
      if (sx < 0 || sx >= width) continue;

      const sIdx = sy * width + sx;
      const mVal = prevMask[sIdx] ?? 0;
      if (mVal <= 0.02) continue;

      const dIdx = y * width + x;
      if (mVal >= 0.4) warpedFgCount++;

      // Check whether pixel at new frame matches the shifted foreground RGB appearance.
      // If a trailing edge pixel suddenly becomes background-colored compared to its
      // shifted source pixel, prune it down so vacated background is never held behind!
      if (hasRgbBuffers && mVal >= 0.2) {
        const sp = sIdx * 4;
        const dp = dIdx * 4;
        const maxCDelta =
          Math.max(
            Math.abs((currRgba![dp] ?? 0) - (prevRgba![sp] ?? 0)),
            Math.abs((currRgba![dp + 1] ?? 0) - (prevRgba![sp + 1] ?? 0)),
            Math.abs((currRgba![dp + 2] ?? 0) - (prevRgba![sp + 2] ?? 0))
          ) / 255;

        if (maxCDelta > 0.12) {
          if (mVal >= 0.4) mismatchCount++;
          // Immediately clear trailing wake where vacated background replaces object color
          warped[dIdx] = maxCDelta > 0.18 ? 0 : mVal * 0.25;
          continue;
        }
      }

      warped[dIdx] = mVal;
    }
  }

  const shiftedBbox = {
    x: Math.max(0, Math.min(width - 1, bbox.x + bestDx)),
    y: Math.max(0, Math.min(height - 1, bbox.y + bestDy)),
    width: bbox.width,
    height: bbox.height,
  };

  const motionDelta = Number.isFinite(bestSad) ? Math.min(1, bestSad) : 1;
  const displacementPx = Math.abs(bestDx) + Math.abs(bestDy);
  const shapeMismatchRatio =
    warpedFgCount > 0 ? mismatchCount / warpedFgCount : 1;

  const needsKeyframe =
    state.framesSinceKeyframe + 1 >= keyframeInterval ||
    motionDelta > 0.11 ||
    shapeMismatchRatio > 0.04 ||
    !Number.isFinite(zeroSad);

  return {
    warpedMask: warped,
    bbox: shiftedBbox,
    needsKeyframe,
    motionDelta,
    displacementPx,
    shapeMismatchRatio,
  };
}
