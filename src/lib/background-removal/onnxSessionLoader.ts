export type SharedSegmentationModelId =
  | "ormbg"
  | "isnet"
  | "birefnet-lite"
  | "modnet"
  | "chroma-only";
export type SharedExecutionProvider = "webgpu" | "wasm" | "cpu";
export type SharedModelDtype = "fp32" | "fp16" | "q8";

export interface SharedModelSpec {
  id: SharedSegmentationModelId;
  hfRepoId: string | null;
  license: string;
  inputSize: number;
  minMultiple: number;
  normalization: "zero-to-one" | "minus-one-to-one" | "imagenet" | "none";
  supportedProviders: SharedExecutionProvider[];
  blockedProviders: SharedExecutionProvider[];
  approxDownloadMb: Record<SharedModelDtype, number>;
  recommendedDtypeByProvider: Partial<Record<SharedExecutionProvider, SharedModelDtype>>;
}

export const SHARED_MODEL_SPECS: Record<SharedSegmentationModelId, SharedModelSpec> = {
  ormbg: {
    id: "ormbg",
    hfRepoId: "onnx-community/ormbg-ONNX",
    license: "Apache-2.0",
    inputSize: 1024,
    minMultiple: 1,
    normalization: "zero-to-one",
    supportedProviders: ["webgpu", "wasm", "cpu"],
    blockedProviders: [],
    approxDownloadMb: { fp32: 168.0, fp16: 84.0, q8: 44.0 },
    recommendedDtypeByProvider: { webgpu: "fp16", wasm: "fp32", cpu: "fp32" },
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
    approxDownloadMb: { fp32: 176.0, fp16: 88.0, q8: 44.0 },
    recommendedDtypeByProvider: { webgpu: "fp16", wasm: "q8", cpu: "q8" },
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
    approxDownloadMb: { fp32: 224.0, fp16: 112.0, q8: 60.0 },
    recommendedDtypeByProvider: { webgpu: "fp16", wasm: "fp32", cpu: "fp32" },
  },
  modnet: {
    id: "modnet",
    hfRepoId: "Xenova/modnet",
    license: "Apache-2.0",
    inputSize: 512,
    minMultiple: 32,
    normalization: "minus-one-to-one",
    supportedProviders: ["wasm", "cpu"],
    blockedProviders: ["webgpu"],
    approxDownloadMb: { fp32: 24.7, fp16: 12.4, q8: 7.0 },
    recommendedDtypeByProvider: { wasm: "fp32", cpu: "fp32" },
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
    approxDownloadMb: { fp32: 0, fp16: 0, q8: 0 },
    recommendedDtypeByProvider: { wasm: "fp32", cpu: "fp32" },
  },
};

export interface LoadedOnnxModelSession {
  modelId: SharedSegmentationModelId;
  provider: SharedExecutionProvider;
  dtype: SharedModelDtype;
  runTensorInference: (
    tensorData: Float32Array,
    dims: [number, number, number, number]
  ) => Promise<{ data: Float32Array; dims: number[] }>;
  dispose: () => Promise<void>;
}

export interface OnnxLoadProgress {
  progress: number;
  message: string;
}

const sessionCache = new Map<string, LoadedOnnxModelSession>();
const pendingLoads = new Map<string, Promise<LoadedOnnxModelSession>>();

function cacheKey(
  modelId: SharedSegmentationModelId,
  provider: SharedExecutionProvider,
  dtype: SharedModelDtype
): string {
  return `${modelId}:${provider}:${dtype}`;
}

export async function isWebGpuRuntimeUsable(): Promise<boolean> {
  if (typeof navigator === "undefined") return false;
  try {
    const gpu = (
      navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown | null> } }
    ).gpu;
    if (!gpu?.requestAdapter) return false;
    return Boolean(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

/**
 * Shared lazy ONNX segmentation loader enforcing provider blocklists,
 * WebGPU -> WASM fallback, and CacheStorage QuotaExceededError recovery.
 */
export async function loadSharedOnnxSession(
  modelId: SharedSegmentationModelId,
  preferredProvider: SharedExecutionProvider,
  preferredDtype: SharedModelDtype,
  onProgress?: (info: OnnxLoadProgress) => void
): Promise<LoadedOnnxModelSession> {
  const meta = SHARED_MODEL_SPECS[modelId];
  if (!meta.hfRepoId) {
    throw new Error(`Model "${modelId}" has no ONNX weights.`);
  }

  let resolvedProvider: SharedExecutionProvider = preferredProvider;
  if (
    meta.blockedProviders.includes(resolvedProvider) ||
    !meta.supportedProviders.includes(resolvedProvider)
  ) {
    resolvedProvider = "wasm";
  }

  let resolvedDtype: SharedModelDtype =
    preferredDtype ?? meta.recommendedDtypeByProvider[resolvedProvider] ?? "fp32";

  if (resolvedProvider === "webgpu" && !(await isWebGpuRuntimeUsable())) {
    resolvedProvider = "wasm";
    resolvedDtype = meta.recommendedDtypeByProvider.wasm ?? "fp32";
  }

  const key = cacheKey(modelId, resolvedProvider, resolvedDtype);
  const existing = sessionCache.get(key);
  if (existing) return existing;
  const inflight = pendingLoads.get(key);
  if (inflight) return inflight;

  const loadPromise = (async (): Promise<LoadedOnnxModelSession> => {
    const { AutoModel, Tensor, env } = await import("@huggingface/transformers");
    env.allowLocalModels = false;

    const tryInstantiate = async (
      device: "webgpu" | "wasm",
      dtype: SharedModelDtype,
      allowCache: boolean
    ): Promise<LoadedOnnxModelSession> => {
      env.useBrowserCache = allowCache;
      const model = (await AutoModel.from_pretrained(meta.hfRepoId!, {
        device,
        dtype,
        progress_callback: (info) => {
          if ("progress" in info && typeof info.progress === "number") {
            const pct = Math.max(0, Math.min(100, Math.round(info.progress)));
            onProgress?.({
              progress: pct,
              message: `Loading ${modelId.toUpperCase()} (${pct}%) — cached locally`,
            });
          }
        },
      })) as unknown as {
        sessions?: { model?: { inputNames?: string[]; outputNames?: string[] } };
        dispose?: () => Promise<void>;
        (inputs: Record<string, unknown>): Promise<
          Record<string, { data: Float32Array | ArrayLike<number>; dims: number[] }>
        >;
      };

      const ortSession = model.sessions?.model;
      const inputName = ortSession?.inputNames?.[0] ?? "pixel_values";
      const outputName = ortSession?.outputNames?.[0];

      return {
        modelId,
        provider: device,
        dtype,
        runTensorInference: async (tensorData, dims) => {
          const tensor = new Tensor("float32", tensorData, dims);
          const outputs = await model({ [inputName]: tensor });
          const outKey = outputName ?? Object.keys(outputs)[0]!;
          const outTensor = outputs[outKey];
          if (!outTensor) {
            throw new Error(`Model "${modelId}" returned empty output.`);
          }
          const data =
            outTensor.data instanceof Float32Array
              ? outTensor.data
              : Float32Array.from(outTensor.data);
          return { data, dims: Array.from(outTensor.dims) };
        },
        dispose: async () => {
          try {
            await model.dispose?.();
          } catch {
            // Ignore cleanup errors
          }
        },
      };
    };

    if (resolvedProvider === "webgpu") {
      try {
        const s = await tryInstantiate("webgpu", resolvedDtype, true);
        sessionCache.set(key, s);
        return s;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("QuotaExceededError")) {
          try {
            const s = await tryInstantiate("webgpu", resolvedDtype, false);
            sessionCache.set(key, s);
            return s;
          } catch {
            // Fall through to WASM
          }
        }
        resolvedProvider = "wasm";
        resolvedDtype = meta.recommendedDtypeByProvider.wasm ?? "fp32";
      }
    }

    const wasmKey = cacheKey(modelId, "wasm", resolvedDtype);
    const cachedWasm = sessionCache.get(wasmKey);
    if (cachedWasm) return cachedWasm;

    try {
      const s = await tryInstantiate("wasm", resolvedDtype, true);
      sessionCache.set(wasmKey, s);
      return s;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("QuotaExceededError")) {
        const s = await tryInstantiate("wasm", resolvedDtype, false);
        sessionCache.set(wasmKey, s);
        return s;
      }
      throw err;
    }
  })();

  pendingLoads.set(key, loadPromise);
  try {
    return await loadPromise;
  } finally {
    pendingLoads.delete(key);
  }
}

export async function disposeAllSharedOnnxSessions(): Promise<void> {
  const entries = Array.from(sessionCache.values());
  sessionCache.clear();
  for (const s of entries) {
    await s.dispose();
  }
}
