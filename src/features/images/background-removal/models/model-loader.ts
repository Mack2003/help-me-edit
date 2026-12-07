import {
  disposeAllSharedOnnxSessions,
  isWebGpuRuntimeUsable as sharedWebGpuCheck,
  loadSharedOnnxSession,
  type LoadedOnnxModelSession,
  type OnnxLoadProgress,
} from "@/lib/background-removal/onnxSessionLoader";
import type {
  ExecutionProvider,
  ModelDtype,
  SegmentationModelId,
} from "../types/background-removal";

export type LoadedOnnxSession = LoadedOnnxModelSession;
export type ModelLoadProgress = OnnxLoadProgress;

export async function isWebGpuRuntimeUsable(): Promise<boolean> {
  return sharedWebGpuCheck();
}

export async function loadSegmentationSession(
  modelId: SegmentationModelId,
  preferredProvider: ExecutionProvider,
  preferredDtype: ModelDtype,
  onProgress?: (info: ModelLoadProgress) => void
): Promise<LoadedOnnxSession> {
  return loadSharedOnnxSession(modelId, preferredProvider, preferredDtype, onProgress);
}

export async function disposeAllLoadedSessions(): Promise<void> {
  await disposeAllSharedOnnxSessions();
}
