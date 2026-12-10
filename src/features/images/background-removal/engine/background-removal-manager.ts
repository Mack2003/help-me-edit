import {
  analyzePreCutoutAlpha,
  buildRefinedMaskFromExistingCutout,
} from "../utils/mask-processing";
import {
  computeChromaKeyMask,
  fuseSegmentationWithChroma,
} from "./chroma-key-engine";
import { compositeRgbaWithMask } from "./compositor";
import { refineAlphaMatte, type RefinedMatteResult } from "./matte-refinement";
import { routeBackgroundRemovalStrategy } from "./model-router";
import { assessMatteQuality } from "./quality-assessor";
import { runSegmentationEngine } from "./segmentation-engine";
import type {
  BackdropHint,
  BackgroundRemovalDiagnostics,
  BgStage,
  DeviceCapabilityInput,
  MatteQualityMetrics,
  RoutingDecision,
  StrategySelection,
} from "../types/background-removal";

export interface PipelineProgressUpdate {
  stage: BgStage;
  progress: number;
  message: string;
}

export interface PipelineExecutionInput {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  device: DeviceCapabilityInput;
  solidBackgroundHex?: string;
  backdropHint?: BackdropHint;
  refineMode?: boolean;
  refinePass?: number;
  shouldCancel?: () => boolean;
  onProgress?: (update: PipelineProgressUpdate) => void;
}

export interface PipelineExecutionOutput {
  rgba: Uint8ClampedArray;
  alphaUint8: Uint8Array;
  diagnostics: BackgroundRemovalDiagnostics;
}

interface CandidateAttempt {
  refined: RefinedMatteResult;
  quality: MatteQualityMetrics;
  actualProvider: StrategySelection["provider"];
  actualDtype: StrategySelection["dtype"];
  strategy: StrategySelection;
}

async function runSingleStrategyAttempt(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  decision: RoutingDecision,
  strategy: StrategySelection,
  refineMode = false,
  refinePass = 1,
  shouldCancel?: () => boolean,
  onProgress?: (update: PipelineProgressUpdate) => void
): Promise<CandidateAttempt> {
  if (shouldCancel?.()) throw new DOMException("Job cancelled", "AbortError");

  const seg = await runSegmentationEngine(
    rgba,
    width,
    height,
    decision.analysis,
    strategy,
    (pct, msg) => {
      onProgress?.({
        stage: pct < 58 ? "loading-model" : "segmenting",
        progress: pct,
        message: msg,
      });
    }
  );

  if (shouldCancel?.()) throw new DOMException("Job cancelled", "AbortError");

  let workingMask = seg.mask;
  if (strategy.useChromaFusion && strategy.modelId !== "chroma-only") {
    const chromaMask = computeChromaKeyMask(rgba, width, height, decision.analysis);
    workingMask = fuseSegmentationWithChroma(workingMask, chromaMask, decision.analysis, rgba, {
      refineMode,
      refinePass,
    });
  }

  onProgress?.({
    stage: "refining-matte",
    progress: 78,
    message: refineMode
      ? "Deep-refining fringes & trapped interior pockets..."
      : "Refining edges & fine details...",
  });
  const refined = refineAlphaMatte(
    workingMask,
    rgba,
    width,
    height,
    strategy.matteProfile,
    Boolean(decision.analysis.hasFineDetailSubject),
    decision.analysis.backdropType,
    { refineMode, refinePass }
  );

  if (shouldCancel?.()) throw new DOMException("Job cancelled", "AbortError");

  onProgress?.({
    stage: "checking-quality",
    progress: 86,
    message: "Checking cutout quality...",
  });
  const quality = assessMatteQuality(
    refined.mask,
    width,
    height,
    decision.analysis,
    refined.componentCount
  );

  return {
    refined,
    quality,
    actualProvider: seg.actualProvider,
    actualDtype: seg.actualDtype,
    strategy,
  };
}

/**
 * Coordinates automatic routing, segmentation, chroma fusion, guided matte refinement,
 * post-inference quality validation, bounded single-retry fallback, and Original RGB
 * preservation compositing entirely on-device.
 */
export async function executeBackgroundRemovalPipeline(
  input: PipelineExecutionInput
): Promise<PipelineExecutionOutput> {
  const {
    rgba,
    width,
    height,
    device,
    solidBackgroundHex,
    backdropHint,
    refineMode = false,
    refinePass = 1,
    shouldCancel,
    onProgress,
  } = input;
  const startedAt = Date.now();

  // Pre-cutout sprite/cutout refinement path (preserves existing outer transparency while
  // scrubbing semi-transparent colored borders & trapped interior background pockets)
  const preCutout = refineMode ? analyzePreCutoutAlpha(rgba, width, height) : null;
  if (refineMode && preCutout?.hasPreExistingCutout) {
    if (shouldCancel?.()) throw new DOMException("Job cancelled", "AbortError");
    onProgress?.({
      stage: "refining-matte",
      progress: 52,
      message: "Refining cutout borders & trapped interior pockets...",
    });
    const effectivePalette: Array<[number, number, number]> = [
      ...(backdropHint?.dominantBorderRgb ? [backdropHint.dominantBorderRgb] : []),
      ...preCutout.fringePalette,
    ];
    const effectiveBackdrop =
      backdropHint && backdropHint.backdropType !== "none"
        ? backdropHint.backdropType
        : preCutout.inferredBackdropType !== "none"
          ? preCutout.inferredBackdropType
          : "solid";
    const seedMask = buildRefinedMaskFromExistingCutout(
      rgba,
      width,
      height,
      {
        ...preCutout,
        fringePalette: effectivePalette,
        inferredBackdropType: effectiveBackdrop,
      },
      refinePass
    );
    const refined = refineAlphaMatte(
      seedMask,
      rgba,
      width,
      height,
      "product-crisp",
      false,
      effectiveBackdrop,
      {
        refineMode: true,
        refinePass,
        overrideExteriorPalette: effectivePalette,
      }
    );
    if (shouldCancel?.()) throw new DOMException("Job cancelled", "AbortError");
    onProgress?.({
      stage: "compositing",
      progress: 90,
      message: "Finalizing refined transparency...",
    });
    const composited = compositeRgbaWithMask(
      refined.decontaminatedRgba,
      refined.mask,
      width,
      height,
      solidBackgroundHex
    );
    return {
      rgba: composited.rgba,
      alphaUint8: composited.alphaUint8,
      diagnostics: {
        modelId: "chroma-only",
        provider: "cpu",
        dtype: "fp32",
        matteProfile: "product-crisp",
        category: "uniform-backdrop",
        backdropType: effectiveBackdrop,
        dominantBorderRgb: effectivePalette[0],
        retriedWithFallback: false,
        qualityScore: 95,
        durationMs: Date.now() - startedAt,
        warnings: [],
        refinePass,
      },
    };
  }

  onProgress?.({
    stage: "analysing",
    progress: 16,
    message: refineMode
      ? "Re-analysing cutout borders & enclosed pockets..."
      : "Analysing image & selecting optimal strategy...",
  });

  const decision = routeBackgroundRemovalStrategy(
    rgba,
    width,
    height,
    device,
    backdropHint,
    refineMode
  );

  let bestAttempt: CandidateAttempt | null = null;
  let retriedWithFallback = false;

  try {
    bestAttempt = await runSingleStrategyAttempt(
      rgba,
      width,
      height,
      decision,
      decision.primary,
      refineMode,
      refinePass,
      shouldCancel,
      onProgress
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    // Primary model/provider failed -> attempt fallback below if configured
    bestAttempt = null;
  }

  if ((!bestAttempt || !bestAttempt.quality.passed) && decision.fallback) {
    if (shouldCancel?.()) throw new DOMException("Job cancelled", "AbortError");
    retriedWithFallback = true;
    onProgress?.({
      stage: "segmenting",
      progress: 64,
      message: "Switching to fallback segmentation strategy...",
    });

    try {
      const fallbackAttempt = await runSingleStrategyAttempt(
        rgba,
        width,
        height,
        decision,
        decision.fallback,
        refineMode,
        refinePass,
        shouldCancel,
        onProgress
      );
      if (!bestAttempt || fallbackAttempt.quality.score > bestAttempt.quality.score) {
        bestAttempt = fallbackAttempt;
      }
    } catch (fallbackErr) {
      if (fallbackErr instanceof DOMException && fallbackErr.name === "AbortError") {
        throw fallbackErr;
      }
      if (!bestAttempt) {
        bestAttempt = null;
      }
    }
  }

  // Last-resort offline/firewall rescue when neural weights cannot be fetched on uniform backdrops
  const hasUniformOrEdgeGrazedBackdrop =
    decision.analysis.borderUniformity >= 0.78 ||
    (decision.analysis.borderInlierRatio >= 0.72 &&
      decision.analysis.borderInlierUniformity >= 0.84);

  if (
    !bestAttempt &&
    hasUniformOrEdgeGrazedBackdrop &&
    decision.analysis.fgBgSeparation >= 0.06
  ) {
    try {
      retriedWithFallback = true;
      bestAttempt = await runSingleStrategyAttempt(
        rgba,
        width,
        height,
        decision,
        {
          modelId: "chroma-only",
          provider: "cpu",
          dtype: "fp32",
          matteProfile: "chroma-assisted",
          useChromaFusion: true,
          reason: "Uniform-backdrop local chroma rescue fallback.",
        },
        refineMode,
        refinePass,
        shouldCancel,
        onProgress
      );
    } catch (chromaErr) {
      if (chromaErr instanceof DOMException && chromaErr.name === "AbortError") {
        throw chromaErr;
      }
      bestAttempt = null;
    }
  }

  if (!bestAttempt) {
    throw new Error("All local background removal strategies failed for this image.");
  }

  onProgress?.({
    stage: "compositing",
    progress: 90,
    message: "Preserving foreground & compositing transparency...",
  });

  const composited = compositeRgbaWithMask(
    bestAttempt.refined.decontaminatedRgba,
    bestAttempt.refined.mask,
    width,
    height,
    solidBackgroundHex
  );

  return {
    rgba: composited.rgba,
    alphaUint8: composited.alphaUint8,
    diagnostics: {
      modelId: bestAttempt.strategy.modelId,
      provider: bestAttempt.actualProvider,
      dtype: bestAttempt.actualDtype,
      matteProfile: bestAttempt.strategy.matteProfile,
      category: decision.analysis.suspectedCategory,
      backdropType: decision.analysis.backdropType,
      dominantBorderRgb: decision.analysis.dominantBorderRgb,
      retriedWithFallback,
      qualityScore: bestAttempt.quality.score,
      durationMs: Date.now() - startedAt,
      warnings: bestAttempt.quality.warnings,
      ...(refineMode ? { refinePass } : {}),
    },
  };
}
