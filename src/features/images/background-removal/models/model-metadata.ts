import type { ModelMetadata, SegmentationModelId } from "../types/background-removal";

/**
 * Verified model catalog backing automatic client-side routing.
 *
 * All models listed here are Apache-2.0 licensed for both weights and runtime code.
 * BiRefNet-lite (MIT) and BEN2 (MIT) were benchmarked and intentionally omitted from
 * runtime defaults because browser tests exceeded 45s WebGPU timeouts and Browser Cache quotas.
 */
export const MODEL_METADATA_MAP: Record<SegmentationModelId, ModelMetadata> = {
  ormbg: {
    id: "ormbg",
    hfRepoId: "onnx-community/ormbg-ONNX",
    license: "Apache-2.0",
    inputSize: 1024,
    minMultiple: 1,
    normalization: "zero-to-one",
    supportedProviders: ["webgpu", "wasm", "cpu"],
    blockedProviders: [],
    approxDownloadMb: {
      fp32: 168.0,
      fp16: 84.0,
    },
    recommendedDtypeByProvider: {
      webgpu: "fp16",
      wasm: "fp32",
      cpu: "fp32",
    },
  },
  modnet: {
    id: "modnet",
    hfRepoId: "Xenova/modnet",
    license: "Apache-2.0",
    inputSize: 512,
    minMultiple: 32,
    normalization: "minus-one-to-one",
    supportedProviders: ["wasm", "cpu"],
    // Verified Phase 1 root cause: onnxruntime-web WebGPU execution corrupts Xenova/modnet
    // output masks into hollow interiors with bright boundary halos on Intel Gen-9 GPUs.
    blockedProviders: ["webgpu"],
    approxDownloadMb: {
      fp32: 24.7,
      fp16: 12.4,
    },
    recommendedDtypeByProvider: {
      wasm: "fp32",
      cpu: "fp32",
    },
  },
  "chroma-only": {
    id: "chroma-only",
    hfRepoId: null,
    license: "MIT (Built-in)",
    inputSize: 0,
    minMultiple: 1,
    normalization: "none",
    supportedProviders: ["cpu", "wasm"],
    blockedProviders: ["webgpu"],
    approxDownloadMb: {
      fp32: 0,
      fp16: 0,
    },
    recommendedDtypeByProvider: {
      wasm: "fp32",
      cpu: "fp32",
    },
  },
};

export function getModelMetadata(modelId: SegmentationModelId): ModelMetadata {
  return MODEL_METADATA_MAP[modelId];
}
