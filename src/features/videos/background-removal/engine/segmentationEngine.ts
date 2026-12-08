import {
  computeAdaptiveBackdropExclusionMask,
  detectFineDetailBackdropScene,
} from "@/lib/background-removal/maskMath";
import {
  isWebGpuRuntimeUsable,
  loadSharedOnnxSession,
} from "@/lib/background-removal/onnxSessionLoader";
import {
  prepareNormalizedTensorCHW,
  unpadAndResizeMask,
} from "@/lib/background-removal/tensorPreprocess";
import type { VideoBackgroundDetection } from "../types/videoBg";

export interface VideoSegmentationOutput {
  mask: Float32Array;
  modelUsed: "ormbg" | "modnet" | "salient-fallback";
  confidence: number;
}

/**
 * Deterministic border-connected & fine-detail saliency mask:
 * - Samples perimeter clusters + illumination-adaptive local backdrop grid.
 * - Preserves closed foreground outlines and same-color body interiors while
 *   removing revealed background holes; in fine-detail/text mode removes outer
 *   page and letter counters while locking thin high-contrast strokes solid.
 */
export function computeBorderSalientFallbackMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  fineDetailOverride?: boolean
): Float32Array {
  if (width === 0 || height === 0) return new Float32Array(0);
  const fineDetailMode =
    fineDetailOverride ?? detectFineDetailBackdropScene(rgba, width, height).isFineDetailScene;
  return computeAdaptiveBackdropExclusionMask(rgba, width, height, {
    fineDetailMode,
  });
}

/**
 * Generates a continuous [0..1] foreground probability matte for a video frame:
 * - On WebGPU: uses high-resolution ORMBG (fp16) across all scenes and objects.
 * - On WASM-only uniform/chroma screens: uses instant (<15ms) border-flood salient
 *   foreground ownership so CPU-only tabs never stall on 168 MB ORMBG WASM downloads.
 * - On WASM-only complex scenes: uses lightweight MODNet WASM (24.7 MB) with salient backup.
 */
export async function segmentVideoKeyframe(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  preferWebGpu: boolean,
  onModelProgress?: (pct: number, msg: string) => void,
  bgInfo?: VideoBackgroundDetection
): Promise<VideoSegmentationOutput> {
  const useGpu = preferWebGpu && (await isWebGpuRuntimeUsable());

  if ((!useGpu && bgInfo?.recommendedMethod === "chroma-key") || bgInfo?.hasFineDetailSubject) {
    const salientMask = computeBorderSalientFallbackMask(
      rgba,
      width,
      height,
      bgInfo?.hasFineDetailSubject
    );
    return {
      mask: salientMask,
      modelUsed: "salient-fallback",
      confidence: bgInfo?.hasFineDetailSubject ? 0.92 : 0.9,
    };
  }

  try {
    const modelId = useGpu ? "ormbg" : "modnet";
    const provider = useGpu ? "webgpu" : "wasm";
    const dtype = useGpu ? "fp16" : "fp32";
    const inputSize = useGpu ? 1024 : 512;
    const minMult = useGpu ? 1 : 32;
    const normMode = useGpu ? "zero-to-one" : "minus-one-to-one";

    const session = await loadSharedOnnxSession(
      modelId,
      provider,
      dtype,
      onModelProgress ? ({ progress, message }) => onModelProgress(progress, message) : undefined
    );

    const { tensor, geometry } = prepareNormalizedTensorCHW(
      rgba,
      width,
      height,
      inputSize,
      normMode,
      minMult
    );

    const out = await session.runTensorInference(tensor, [
      1,
      3,
      geometry.targetHeight,
      geometry.targetWidth,
    ]);
    const maskH = out.dims[out.dims.length - 2] ?? geometry.targetHeight;
    const maskW = out.dims[out.dims.length - 1] ?? geometry.targetWidth;
    const maskLen = maskH * maskW;

    let needsSigmoid = false;
    for (let i = 0; i < Math.min(maskLen, out.data.length); i++) {
      const v = out.data[i] ?? 0;
      if (v < -1e-4 || v > 1 + 1e-4) {
        needsSigmoid = true;
        break;
      }
    }

    const norm = new Float32Array(maskLen);
    for (let i = 0; i < maskLen; i++) {
      const v = out.data[i] ?? 0;
      const p = needsSigmoid ? 1 / (1 + Math.exp(-v)) : v;
      norm[i] = p < 0 ? 0 : p > 1 ? 1 : p;
    }

    const resized = unpadAndResizeMask(norm, maskW, maskH, geometry, width, height);

    let fgCount = 0;
    for (let i = 0; i < resized.length; i++) {
      if ((resized[i] ?? 0) >= 0.5) fgCount++;
    }
    const fgRatio = fgCount / Math.max(1, resized.length);
    if (fgRatio >= 0.004 && fgRatio <= 0.98) {
      return {
        mask: resized,
        modelUsed: modelId,
        confidence: useGpu ? 0.94 : 0.86,
      };
    }
  } catch {
    // Fall back gracefully when offline or session cannot load
  }

  const fallbackMask = computeBorderSalientFallbackMask(rgba, width, height);
  return {
    mask: fallbackMask,
    modelUsed: "salient-fallback",
    confidence: 0.78,
  };
}
