export type VideoRemovalMethod = "auto" | "ai" | "chroma-key";
export type VideoBgKind = "green-screen" | "blue-screen" | "uniform" | "complex";
export type ChromaKeyTargetColor = "auto" | "green" | "blue" | "custom";
export type VideoProcessingPreference = "fast" | "balanced" | "high-quality";
export type VideoPreviewMode = "processed" | "original" | "mask";

export interface ForegroundObjectCandidate {
  id: number;
  label: string;
  pixelCount: number;
  areaRatio: number;
  bbox: { x: number; y: number; width: number; height: number };
  centroid: { x: number; y: number };
  selected: boolean;
}

export interface VideoBackgroundDetection {
  backgroundType: VideoBgKind;
  dominantRgb: [number, number, number];
  dominantHex: string;
  uniformity: number; // 0..1
  lightingVariation: number; // 0..1
  hasFineDetailSubject?: boolean;
  recommendedMethod: "ai" | "chroma-key";
  reasoning: string;
}

export interface VideoForegroundDetection {
  objectCount: number;
  candidates: ForegroundObjectCandidate[];
  selectedObjectIds: number[];
  confidence: number; // 0..1
  previewMask: Float32Array;
  previewWidth: number;
  previewHeight: number;
}

export interface VideoSceneAnalysis {
  width: number;
  height: number;
  durationSec: number;
  fps: number | null;
  sampledFrameCount: number;
  motionScore: number; // 0..1 mean inter-frame change
  background: VideoBackgroundDetection;
  foreground: VideoForegroundDetection;
  previewRgba: Uint8ClampedArray;
  limitations: string[];
}

export interface VideoBgRemovalControls {
  removalMethod: VideoRemovalMethod;
  qualityPreference: VideoProcessingPreference;
  chromaColorMode: ChromaKeyTargetColor;
  chromaCustomHex: string;
  chromaTolerance: number; // 0..100
  chromaSoftness: number; // 0..100
  edgeRefinement: number; // 0..100
  edgeFeathering: number; // 0..100 (conservative 0..4px)
  spillSuppression: number; // 0..100
  selectedObjectIds?: number[];
  manualKeepMask?: Uint8Array;
  manualEraseMask?: Uint8Array;
  manualMaskWidth?: number;
  manualMaskHeight?: number;
}

export const DEFAULT_VIDEO_BG_CONTROLS: VideoBgRemovalControls = {
  removalMethod: "auto",
  qualityPreference: "balanced",
  chromaColorMode: "auto",
  chromaCustomHex: "#18b832",
  chromaTolerance: 44,
  chromaSoftness: 32,
  edgeRefinement: 72,
  edgeFeathering: 20,
  spillSuppression: 68,
};

export interface FrameTrackingState {
  prevLuma: Float32Array | null;
  prevRgba: Uint8ClampedArray | null;
  prevMask: Float32Array | null;
  prevEdgeAlpha: Float32Array | null;
  prevBbox: { x: number; y: number; width: number; height: number } | null;
  framesSinceKeyframe: number;
  lastKeyMask: Float32Array | null;
}

export interface VideoExportCapability {
  supportsTransparentWebm: boolean;
  supportsTransparentMkv: boolean;
  recommendedTransparentFormat: "webm" | "mkv" | null;
  warning?: string;
}
