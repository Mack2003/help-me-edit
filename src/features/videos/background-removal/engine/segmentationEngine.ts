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

function perceptualDistSq(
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
  return 0.299 * dr * dr + 0.587 * dg * dg + 0.114 * db * db;
}

/**
 * Deterministic border-connected saliency fallback used when neural weights are
 * unavailable offline or fail to initialize. Samples outer edges to establish
 * likely backdrop chromaticity and flood-fills inward only through low-gradient regions.
 */
export function computeBorderSalientFallbackMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const n = width * height;
  const mask = new Float32Array(n);
  if (n === 0) return mask;

  // Estimate dominant border color
  let br = 0;
  let bg = 0;
  let bb = 0;
  let bc = 0;
  for (let x = 0; x < width; x++) {
    const top = x * 4;
    const bot = ((height - 1) * width + x) * 4;
    br += (rgba[top] ?? 0) + (rgba[bot] ?? 0);
    bg += (rgba[top + 1] ?? 0) + (rgba[bot + 1] ?? 0);
    bb += (rgba[top + 2] ?? 0) + (rgba[bot + 2] ?? 0);
    bc += 2;
  }
  const mr = br / Math.max(1, bc);
  const mg = bg / Math.max(1, bc);
  const mb = bb / Math.max(1, bc);

  const visitedBg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const maxDistSq = 0.025;

  const trySeed = (idx: number) => {
    if (visitedBg[idx]) return;
    const p = idx * 4;
    const dSq = perceptualDistSq(rgba[p] ?? 0, rgba[p + 1] ?? 0, rgba[p + 2] ?? 0, mr, mg, mb);
    if (dSq <= maxDistSq) {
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

  for (let i = 0; i < n; i++) {
    mask[i] = visitedBg[i] ? 0 : 1;
  }
  return mask;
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

  if (!useGpu && bgInfo?.recommendedMethod === "chroma-key") {
    const salientMask = computeBorderSalientFallbackMask(rgba, width, height);
    return {
      mask: salientMask,
      modelUsed: "salient-fallback",
      confidence: 0.9,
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
