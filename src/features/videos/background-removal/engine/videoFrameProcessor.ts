import { extractNormalizedLuma } from "@/lib/background-removal/maskMath";
import { buildSoftAlphaMatte } from "./alphaMattingEngine";
import { applyOwnershipProtectedChromaKey } from "./chromaKeyEngine";
import { applyBoundaryColorDespill } from "./colorDespillEngine";
import { refineAndStabilizeEdges } from "./edgeRefinementEngine";
import { applyForegroundSelectionOverrides } from "./foregroundDetector";
import { trackMaskAcrossFrames } from "./objectTracker";
import {
  computeBorderSalientFallbackMask,
  segmentVideoKeyframe,
} from "./segmentationEngine";
import type {
  FrameTrackingState,
  VideoBackgroundDetection,
  VideoBgRemovalControls,
  VideoPreviewMode,
} from "../types/videoBg";

export interface ProcessedVideoFrame {
  rgba: Uint8ClampedArray;
  alpha: Float32Array;
  trackingState: FrameTrackingState;
}

export function createInitialTrackingState(): FrameTrackingState {
  return {
    prevLuma: null,
    prevRgba: null,
    prevMask: null,
    prevEdgeAlpha: null,
    prevBbox: null,
    framesSinceKeyframe: 0,
    lastKeyMask: null,
  };
}

/**
 * Resolves effective removal mode between auto-detection and user override.
 */
export function resolveEffectiveRemovalMethod(
  controls: VideoBgRemovalControls,
  bg: VideoBackgroundDetection
): "ai" | "chroma-key" {
  if (controls.removalMethod === "ai") return "ai";
  if (controls.removalMethod === "chroma-key") return "chroma-key";
  return bg.recommendedMethod;
}

/**
 * Processes a single decoded RGBA video frame through the full multi-stage pipeline:
 * 1) Keyframe AI segmentation + motion-aware temporal tracking
 * 2) Foreground object selection & manual keep/erase brush ownership
 * 3) Optional ownership-protected YCbCr chroma keying (never deletes foreground colors)
 * 4) 3-zone trimap soft alpha matte estimation
 * 5) Speckle/hole cleanup, Guided Filter edge lock & temporal stabilization
 * 6) Boundary-only green/blue spill suppression (core greens preserved)
 */
export async function processVideoFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  bgInfo: VideoBackgroundDetection,
  controls: VideoBgRemovalControls,
  trackingState: FrameTrackingState,
  preferWebGpu: boolean,
  onModelProgress?: (pct: number, msg: string) => void
): Promise<ProcessedVideoFrame> {
  const currLuma = extractNormalizedLuma(rgba, width, height);
  const method = resolveEffectiveRemovalMethod(controls, bgInfo);

  let rawOwnership: Float32Array;
  let nextFramesSinceKeyframe = trackingState.framesSinceKeyframe + 1;
  let nextBbox = trackingState.prevBbox;

  if (
    !trackingState.prevMask ||
    !trackingState.prevLuma ||
    trackingState.prevMask.length !== width * height
  ) {
    // Initial keyframe segmentation establishes foreground ownership before anything else
    const seg = await segmentVideoKeyframe(
      rgba,
      width,
      height,
      preferWebGpu,
      onModelProgress,
      bgInfo
    );
    rawOwnership = seg.mask;
    nextFramesSinceKeyframe = 0;
  } else {
    const track = trackMaskAcrossFrames(
      trackingState.prevLuma,
      currLuma,
      trackingState.prevMask,
      width,
      height,
      trackingState,
      controls.qualityPreference,
      trackingState.prevRgba,
      rgba
    );
    nextBbox = track.bbox;

    // On uniform/chroma backdrops in WASM or when significant motion/shape mismatch is detected,
    // immediately recompute current-frame ownership so zero trailing background stays behind.
    const forceChromaMovingRefresh =
      method === "chroma-key" &&
      !preferWebGpu &&
      (track.displacementPx >= 1 || track.shapeMismatchRatio > 0.01);

    if (track.needsKeyframe || forceChromaMovingRefresh) {
      const seg = await segmentVideoKeyframe(
        rgba,
        width,
        height,
        preferWebGpu,
        undefined,
        bgInfo
      );
      // Do NOT keep stale prevMask tails over vacated pixels on keyframe resets
      rawOwnership = seg.mask;
      nextFramesSinceKeyframe = 0;
    } else {
      rawOwnership = track.warpedMask;
    }
  }

  // Reconcile current-frame salient background boundary on chroma-key or fine-detail frames
  // so moving objects never trap vacated pixels inside prevMask and strokes stay sharp at 1.0
  const fineDetailMode = Boolean(bgInfo.hasFineDetailSubject);
  if (method === "chroma-key" || fineDetailMode) {
    const salient = computeBorderSalientFallbackMask(rgba, width, height, fineDetailMode);
    if (fineDetailMode) {
      rawOwnership = salient;
    } else {
      for (let i = 0; i < rawOwnership.length; i++) {
        if (nextFramesSinceKeyframe === 0) {
          rawOwnership[i] = Math.max(rawOwnership[i] ?? 0, salient[i] ?? 0);
        } else if ((salient[i] ?? 0) === 0 && (rawOwnership[i] ?? 0) < 0.72) {
          rawOwnership[i] = Math.min(rawOwnership[i] ?? 0, 0.25);
        }
      }
    }
  }

  // Apply multi-object ID filter & user brush masks cleanly to establish ownership
  const ownershipMask = applyForegroundSelectionOverrides(rawOwnership, width, height, {
    selectedObjectIds: controls.selectedObjectIds,
    manualKeepMask: controls.manualKeepMask,
    manualEraseMask: controls.manualEraseMask,
    manualMaskWidth: controls.manualMaskWidth,
    manualMaskHeight: controls.manualMaskHeight,
  });

  // Establish initial probability map depending on Mode A (AI) vs Mode B (Ownership-Protected Chroma)
  const workingProb =
    method === "chroma-key" && !fineDetailMode
      ? applyOwnershipProtectedChromaKey(rgba, ownershipMask, width, height, {
          targetColorMode: controls.chromaColorMode,
          detectedBgRgb: bgInfo.dominantRgb,
          customHex: controls.chromaCustomHex,
          tolerance: controls.chromaTolerance,
          softness: controls.chromaSoftness,
          lightingVariation: bgInfo.lightingVariation,
          fineDetailMode,
        })
      : ownershipMask;

  // 3-zone trimap soft alpha matte (locks solid foreground cores to 1.0; crisp in fine-detail/text mode)
  const matte = buildSoftAlphaMatte(
    workingProb,
    rgba,
    width,
    height,
    controls.edgeRefinement,
    fineDetailMode
  );

  // Speckle cleanup + color-aware hole handling + conservative feather + stationary stabilization
  const stabilizedAlpha = refineAndStabilizeEdges(
    matte.alpha,
    matte.trimapCore,
    width,
    height,
    {
      featherStrength: controls.edgeFeathering,
      prevEdgeAlpha: trackingState.prevEdgeAlpha,
      prevLuma: trackingState.prevLuma,
      currLuma,
      prevRgba: trackingState.prevRgba,
      currRgba: rgba,
      preserveFineDetails: fineDetailMode,
    }
  );

  // Re-assert user manual brush locks strictly after temporal filtering
  const finalAlpha = applyForegroundSelectionOverrides(stabilizedAlpha, width, height, {
    manualKeepMask: controls.manualKeepMask,
    manualEraseMask: controls.manualEraseMask,
    manualMaskWidth: controls.manualMaskWidth,
    manualMaskHeight: controls.manualMaskHeight,
  });

  // Boundary-only spill suppression (keeps interior object greens intact!)
  const despilledRgba = applyBoundaryColorDespill(
    rgba,
    finalAlpha,
    matte.trimapCore,
    width,
    height,
    method === "chroma-key" && controls.chromaColorMode === "blue"
      ? "blue-screen"
      : method === "chroma-key" && controls.chromaColorMode === "green"
        ? "green-screen"
        : bgInfo.backgroundType,
    controls.spillSuppression
  );

  const outRgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const aByte = Math.max(0, Math.min(255, Math.round((finalAlpha[i] ?? 0) * 255)));
    if (aByte === 0) {
      outRgba[p] = 0;
      outRgba[p + 1] = 0;
      outRgba[p + 2] = 0;
      outRgba[p + 3] = 0;
    } else {
      outRgba[p] = despilledRgba[p] ?? 0;
      outRgba[p + 1] = despilledRgba[p + 1] ?? 0;
      outRgba[p + 2] = despilledRgba[p + 2] ?? 0;
      outRgba[p + 3] = aByte;
    }
  }

  return {
    rgba: outRgba,
    alpha: finalAlpha,
    trackingState: {
      prevLuma: currLuma,
      prevRgba: new Uint8ClampedArray(rgba),
      prevMask: ownershipMask,
      prevEdgeAlpha: finalAlpha,
      prevBbox: nextBbox,
      framesSinceKeyframe: nextFramesSinceKeyframe,
      lastKeyMask: trackingState.lastKeyMask,
    },
  };
}

/**
 * Generates an instant preview RGBA image in the UI (`processed`, `original`, or `mask`)
 * without re-running full video encoding.
 */
export async function renderBgPreviewImage(
  previewRgba: Uint8ClampedArray,
  width: number,
  height: number,
  bgInfo: VideoBackgroundDetection,
  controls: VideoBgRemovalControls,
  previewMode: VideoPreviewMode,
  bgStyle: "solid" | "blur" | "transparent",
  bgHex: string,
  preferWebGpu: boolean,
  cachedKeyMask?: Float32Array
): Promise<{ rgba: Uint8ClampedArray; ownershipMask: Float32Array }> {
  if (previewMode === "original") {
    return {
      rgba: new Uint8ClampedArray(previewRgba),
      ownershipMask: cachedKeyMask ?? new Float32Array(width * height).fill(1),
    };
  }

  const initialState: FrameTrackingState = cachedKeyMask
    ? {
        prevLuma: extractNormalizedLuma(previewRgba, width, height),
        prevRgba: new Uint8ClampedArray(previewRgba),
        prevMask: cachedKeyMask,
        prevEdgeAlpha: null,
        prevBbox: null,
        framesSinceKeyframe: -1, // Use cached keyframe directly for snappy slider response
        lastKeyMask: cachedKeyMask,
      }
    : createInitialTrackingState();

  const processed = await processVideoFrame(
    previewRgba,
    width,
    height,
    bgInfo,
    controls,
    initialState,
    preferWebGpu
  );

  const n = width * height;
  const out = new Uint8ClampedArray(n * 4);

  if (previewMode === "mask") {
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const v = Math.max(0, Math.min(255, Math.round((processed.alpha[i] ?? 0) * 255)));
      out[p] = v;
      out[p + 1] = v;
      out[p + 2] = v;
      out[p + 3] = 255;
    }
    return { rgba: out, ownershipMask: processed.trackingState.prevMask ?? processed.alpha };
  }

  if (bgStyle === "solid") {
    const clean = bgHex.replace("#", "").trim();
    const sr = /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean.slice(0, 2), 16) : 15;
    const sg = /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean.slice(2, 4), 16) : 23;
    const sb = /^[0-9a-fA-F]{6}$/.test(clean) ? parseInt(clean.slice(4, 6), 16) : 42;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const a = (processed.rgba[p + 3] ?? 0) / 255;
      out[p] = Math.round((processed.rgba[p] ?? 0) * a + sr * (1 - a));
      out[p + 1] = Math.round((processed.rgba[p + 1] ?? 0) * a + sg * (1 - a));
      out[p + 2] = Math.round((processed.rgba[p + 2] ?? 0) * a + sb * (1 - a));
      out[p + 3] = 255;
    }
    return { rgba: out, ownershipMask: processed.trackingState.prevMask ?? processed.alpha };
  }

  return {
    rgba: processed.rgba,
    ownershipMask: processed.trackingState.prevMask ?? processed.alpha,
  };
}
