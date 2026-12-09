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
    workingMask = fuseSegmentationWithChroma(workingMask, chromaMask, decision.analysis, rgba);
  }

  onProgress?.({
    stage: "refining-matte",
    progress: 78,
    message: "Refining edges & fine details...",
  });
  const refined = refineAlphaMatte(
    workingMask,
    rgba,
    width,
    height,
    strategy.matteProfile,
    Boolean(decision.analysis.hasFineDetailSubject),
    decision.analysis.backdropType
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
    shouldCancel,
    onProgress,
  } = input;
  const startedAt = Date.now();

  onProgress?.({
    stage: "analysing",
    progress: 16,
    message: "Analysing image & selecting optimal strategy...",
  });

  const decision = routeBackgroundRemovalStrategy(rgba, width, height, device, backdropHint);

  let bestAttempt: CandidateAttempt | null = null;
  let retriedWithFallback = false;

  try {
    bestAttempt = await runSingleStrategyAttempt(
      rgba,
      width,
      height,
      decision,
      decision.primary,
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
      retriedWithFallback,
      qualityScore: bestAttempt.quality.score,
      durationMs: Date.now() - startedAt,
      warnings: bestAttempt.quality.warnings,
    },
  };
}
