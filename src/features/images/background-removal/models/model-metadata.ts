import type { ModelMetadata, SegmentationModelId } from "../types/background-removal";

/**
 * Verified model catalog backing automatic client-side routing.
 *
 * All models listed here use permissive commercial licenses (Apache-2.0 or MIT).
 * Heavyweight 1 GB BiRefNet / 219 MB BEN2 ONNX variants are intentionally excluded
 * from default browser cache quotas; WASM general scenes use quantized ISNet-ONNX (44 MB)
 * while human portraits keep lightweight MODNet (24.7 MB).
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
      q8: 44.0,
    },
    recommendedDtypeByProvider: {
      webgpu: "fp16",
      wasm: "fp32",
      cpu: "fp32",
    },
  },
  isnet: {
    id: "isnet",
    hfRepoId: "onnx-community/ISNet-ONNX",
    license: "Apache-2.0",
    inputSize: 1024,
    minMultiple: 1,
    normalization: "zero-to-one",
    supportedProviders: ["webgpu", "wasm", "cpu"],
    blockedProviders: [],
    approxDownloadMb: {
      fp32: 176.0,
      fp16: 88.0,
      q8: 44.0,
    },
    recommendedDtypeByProvider: {
      webgpu: "fp16",
      wasm: "q8",
      cpu: "q8",
    },
  },
  "birefnet-lite": {
    id: "birefnet-lite",
    hfRepoId: "studioludens/birefnet-lite-512",
    license: "MIT",
    inputSize: 512,
    minMultiple: 32,
    normalization: "imagenet",
    supportedProviders: ["webgpu", "wasm", "cpu"],
    blockedProviders: [],
    approxDownloadMb: {
      fp32: 224.0,
      fp16: 112.0,
      q8: 60.0,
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
      q8: 7.0,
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
      q8: 0,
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
