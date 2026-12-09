import { computeChromaKeyMask } from "./chroma-key-engine";
import { loadSegmentationSession } from "../models/model-loader";
import { defaultModelRegistry } from "../models/model-registry";
import type {
  ExecutionProvider,
  ImageAnalysisCharacteristics,
  ModelDtype,
  StrategySelection,
} from "../types/background-removal";
import {
  prepareNormalizedTensorCHW,
  unpadAndResizeMask,
} from "../utils/image-preprocessing";

export interface SegmentationOutput {
  mask: Float32Array;
  actualProvider: ExecutionProvider;
  actualDtype: ModelDtype;
}

/**
 * Executes foreground segmentation independently of Original RGB modification,
 * returning a continuous [0..1] foreground probability mask aligned cleanly to
 * original image dimensions.
 */
export async function runSegmentationEngine(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  analysis: ImageAnalysisCharacteristics,
  strategy: StrategySelection,
  onProgress?: (pct: number, msg: string) => void
): Promise<SegmentationOutput> {
  if (strategy.modelId === "chroma-only") {
    onProgress?.(60, "Isolating uniform backdrop...");
    const mask = computeChromaKeyMask(rgba, width, height, analysis);
    return {
      mask,
      actualProvider: "cpu",
      actualDtype: "fp32",
    };
  }

  const meta = defaultModelRegistry.get(strategy.modelId);
  onProgress?.(22, `Loading ${strategy.modelId.toUpperCase()} model...`);

  const session = await loadSegmentationSession(
    strategy.modelId,
    strategy.provider,
    strategy.dtype,
    ({ progress, message }) => {
      // Map download 0..100% into overall 22..56% stage window
      onProgress?.(22 + Math.round(progress * 0.34), message);
    }
  );

  onProgress?.(62, "Preparing aspect-preserving tensor...");
  const normMode =
    meta.normalization === "imagenet"
      ? "imagenet"
      : meta.normalization === "minus-one-to-one"
        ? "minus-one-to-one"
        : "zero-to-one";
  const { tensor, geometry } = prepareNormalizedTensorCHW(
    rgba,
    width,
    height,
    meta.inputSize,
    normMode,
    meta.minMultiple
  );

  onProgress?.(68, "Segmenting foreground subject...");
  const rawResult = await session.runTensorInference(tensor, [
    1,
    3,
    geometry.targetHeight,
    geometry.targetWidth,
  ]);

  const rawData = rawResult.data;
  const dims = rawResult.dims;
  const maskH = dims[dims.length - 2] ?? geometry.targetHeight;
  const maskW = dims[dims.length - 1] ?? geometry.targetWidth;
  const maskLen = maskH * maskW;

  // Apply logistic sigmoid only when model emits raw logits outside [0, 1]
  let needsSigmoid = false;
  for (let i = 0; i < Math.min(maskLen, rawData.length); i++) {
    const v = rawData[i] ?? 0;
    if (v < -1e-4 || v > 1 + 1e-4) {
      needsSigmoid = true;
      break;
    }
  }

  const normalizedMask = new Float32Array(maskLen);
  if (needsSigmoid) {
    for (let i = 0; i < maskLen; i++) {
      const z = rawData[i] ?? 0;
      normalizedMask[i] = 1 / (1 + Math.exp(-z));
    }
  } else {
    for (let i = 0; i < maskLen; i++) {
      const v = rawData[i] ?? 0;
      normalizedMask[i] = v < 0 ? 0 : v > 1 ? 1 : v;
    }
  }

  const alignedMask = unpadAndResizeMask(
    normalizedMask,
    maskW,
    maskH,
    geometry,
    width,
    height
  );

  return {
    mask: alignedMask,
    actualProvider: session.provider,
    actualDtype: session.dtype,
  };
}
