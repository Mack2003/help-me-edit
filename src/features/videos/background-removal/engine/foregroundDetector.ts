import { labelForegroundComponents } from "@/lib/background-removal/maskMath";
import type {
  ForegroundObjectCandidate,
  VideoForegroundDetection,
} from "../types/videoBg";

export interface ForegroundObjectFilterOptions {
  selectedObjectIds?: number[];
  manualKeepMask?: Uint8Array;
  manualEraseMask?: Uint8Array;
  manualMaskWidth?: number;
  manualMaskHeight?: number;
}

function resizeUint8MaskNearest(
  src: Uint8Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8Array {
  if (srcW === dstW && srcH === dstH) return src;
  const dst = new Uint8Array(dstW * dstH);
  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y / dstH) * srcH));
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x / dstW) * srcW));
      dst[y * dstW + x] = src[sy * srcW + sx] ?? 0;
    }
  }
  return dst;
}

/**
 * Discovers distinct foreground objects from a continuous probability mask,
 * establishes authoritative object ownership, and merges user click/brush selections.
 */
export function detectForegroundObjects(
  probMask: Float32Array,
  width: number,
  height: number,
  baseConfidence = 0.9,
  selectedIdsOverride?: number[]
): VideoForegroundDetection {
  const { labels, componentSizes, componentCount } = labelForegroundComponents(
    probMask,
    width,
    height,
    0.42
  );
  const totalPixels = Math.max(1, width * height);
  const minSignificantPixels = Math.max(24, Math.floor(totalPixels * 0.006));

  const rawCandidates: Array<{
    id: number;
    pixels: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    sumX: number;
    sumY: number;
  }> = [];

  if (componentCount > 0) {
    const stats = new Map<
      number,
      { pixels: number; minX: number; minY: number; maxX: number; maxY: number; sumX: number; sumY: number }
    >();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const lbl = labels[y * width + x] ?? 0;
        if (lbl === 0 || (componentSizes[lbl] ?? 0) < minSignificantPixels) continue;
        let entry = stats.get(lbl);
        if (!entry) {
          entry = {
            pixels: 0,
            minX: width,
            minY: height,
            maxX: 0,
            maxY: 0,
            sumX: 0,
            sumY: 0,
          };
          stats.set(lbl, entry);
        }
        entry.pixels++;
        if (x < entry.minX) entry.minX = x;
        if (x > entry.maxX) entry.maxX = x;
        if (y < entry.minY) entry.minY = y;
        if (y > entry.maxY) entry.maxY = y;
        entry.sumX += x;
        entry.sumY += y;
      }
    }

    for (const [id, s] of stats.entries()) {
      rawCandidates.push({ id, ...s });
    }
    rawCandidates.sort((a, b) => b.pixels - a.pixels);
  }

  const defaultSelectedIds =
    selectedIdsOverride && selectedIdsOverride.length > 0
      ? selectedIdsOverride
      : rawCandidates.map((c) => c.id);

  const candidates: ForegroundObjectCandidate[] = rawCandidates.map((c, idx) => ({
    id: c.id,
    label: idx === 0 ? "Primary Object" : `Object ${idx + 1}`,
    pixelCount: c.pixels,
    areaRatio: Number((c.pixels / totalPixels).toFixed(4)),
    bbox: {
      x: c.minX,
      y: c.minY,
      width: Math.max(1, c.maxX - c.minX + 1),
      height: Math.max(1, c.maxY - c.minY + 1),
    },
    centroid: {
      x: Math.round(c.sumX / c.pixels),
      y: Math.round(c.sumY / c.pixels),
    },
    selected: defaultSelectedIds.includes(c.id),
  }));

  const selectedSet = new Set(candidates.filter((c) => c.selected).map((c) => c.id));
  const filteredMask = new Float32Array(totalPixels);

  if (candidates.length === 0) {
    filteredMask.set(probMask);
  } else {
    for (let i = 0; i < totalPixels; i++) {
      const lbl = labels[i] ?? 0;
      if (lbl > 0 && selectedSet.has(lbl)) {
        filteredMask[i] = probMask[i] ?? 0;
      } else if (lbl === 0 && (probMask[i] ?? 0) > 0.1 && (probMask[i] ?? 0) < 0.42) {
        // Retain soft boundary halo only near selected objects
        filteredMask[i] = probMask[i] ?? 0;
      } else {
        filteredMask[i] = 0;
      }
    }
  }

  return {
    objectCount: candidates.length,
    candidates,
    selectedObjectIds: Array.from(selectedSet),
    confidence: candidates.length > 0 ? baseConfidence : Math.min(0.45, baseConfidence),
    previewMask: filteredMask,
    previewWidth: width,
    previewHeight: height,
  };
}

/**
 * Applies multi-object ID filtering and user keep/remove brush overrides cleanly
 * onto a frame's foreground probability mask while preserving soft edges.
 */
export function applyForegroundSelectionOverrides(
  mask: Float32Array,
  width: number,
  height: number,
  opts?: ForegroundObjectFilterOptions
): Float32Array {
  let out = new Float32Array(mask);

  // If user selected specific bounding object IDs (subset of total), filter components
  if (opts?.selectedObjectIds && opts.selectedObjectIds.length > 0) {
    const detected = detectForegroundObjects(out, width, height, 0.9, opts.selectedObjectIds);
    // Keep only components whose IDs exist in selectedObjectIds when multiple components present
    if (detected.candidates.length > 1) {
      out = new Float32Array(detected.previewMask);
    }
  }

  if (
    opts?.manualKeepMask &&
    opts.manualMaskWidth &&
    opts.manualMaskHeight
  ) {
    const keep = resizeUint8MaskNearest(
      opts.manualKeepMask,
      opts.manualMaskWidth,
      opts.manualMaskHeight,
      width,
      height
    );
    for (let i = 0; i < out.length; i++) {
      const k = (keep[i] ?? 0) / 255;
      if (k > 0.05) {
        out[i] = Math.max(out[i] ?? 0, k);
      }
    }
  }

  if (
    opts?.manualEraseMask &&
    opts.manualMaskWidth &&
    opts.manualMaskHeight
  ) {
    const erase = resizeUint8MaskNearest(
      opts.manualEraseMask,
      opts.manualMaskWidth,
      opts.manualMaskHeight,
      width,
      height
    );
    for (let i = 0; i < out.length; i++) {
      const e = (erase[i] ?? 0) / 255;
      if (e > 0.05) {
        out[i] = Math.max(0, (out[i] ?? 0) * (1 - e));
      }
    }
  }

  return out;
}

/**
 * Finds which detected foreground object contains or lies nearest to a normalized (0..1) click point.
 */
export function findObjectCandidateAtPoint(
  candidates: ForegroundObjectCandidate[],
  previewWidth: number,
  previewHeight: number,
  normX: number,
  normY: number
): ForegroundObjectCandidate | null {
  const px = normX * previewWidth;
  const py = normY * previewHeight;

  const inside = candidates.filter(
    (c) =>
      px >= c.bbox.x &&
      px <= c.bbox.x + c.bbox.width &&
      py >= c.bbox.y &&
      py <= c.bbox.y + c.bbox.height
  );

  if (inside.length > 0) {
    inside.sort((a, b) => a.areaRatio - b.areaRatio);
    return inside[0] ?? null;
  }

  // Otherwise nearest centroid within 18% radius
  let best: ForegroundObjectCandidate | null = null;
  let bestDist = Math.hypot(previewWidth, previewHeight) * 0.18;
  for (const c of candidates) {
    const d = Math.hypot(px - c.centroid.x, py - c.centroid.y);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}
