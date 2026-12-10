import type { ImageFormat } from "@/types/media";
import type { BackgroundFillMode, ImageTargetFormat } from "@/features/images/types";

export type SubjectCategory =
  | "human-portrait"
  | "full-body-human"
  | "product-object"
  | "animal"
  | "cartoon-illustration"
  | "complex-scene"
  | "uniform-backdrop";

export type SegmentationModelId =
  | "ormbg"
  | "isnet"
  | "birefnet-lite"
  | "modnet"
  | "chroma-only";
export type ExecutionProvider = "webgpu" | "wasm" | "cpu";
export type ModelDtype = "fp32" | "fp16" | "q8";

export type MatteProfile =
  | "portrait-soft"
  | "product-crisp"
  | "illustration-sharp"
  | "general-balanced"
  | "chroma-assisted";

export type UniformBackdropType =
  | "none"
  | "white"
  | "black"
  | "green-screen"
  | "blue-screen"
  | "solid";

export interface DeviceCapabilityInput {
  webGpu: boolean;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  crossOriginIsolated: boolean;
}

export interface ImageAnalysisCharacteristics {
  width: number;
  height: number;
  aspectRatio: number;
  megapixels: number;
  borderUniformity: number; // 0..1 (1 = perfectly flat border)
  borderInlierRatio: number; // 0..1 fraction of perimeter matching dominant backdrop cluster
  borderInlierUniformity: number; // 0..1 uniformity within dominant perimeter cluster
  dominantBorderRgb: [number, number, number];
  backdropType: UniformBackdropType;
  fgBgSeparation: number; // 0..1 perceptual difference center vs border
  edgeDensity: number; // 0..1 normalized gradient density
  flatRegionRatio: number; // 0..1 ratio of low-gradient flat regions (cartoon/vector signal)
  saturationMean: number; // 0..1
  skinToneRatio: number; // 0..1 heuristic in center upper ROI
  centerSaliency: number; // 0..1 center edge/contrast activity vs outer margin
  hasFineDetailSubject?: boolean;
  suspectedCategory: SubjectCategory;
}

export interface BackdropHint {
  backdropType: UniformBackdropType;
  dominantBorderRgb: [number, number, number];
}

export interface ModelMetadata {
  id: SegmentationModelId;
  hfRepoId: string | null;
  license: string;
  inputSize: number;
  minMultiple: number;
  normalization: "zero-to-one" | "minus-one-to-one" | "imagenet" | "none";
  supportedProviders: ExecutionProvider[];
  /**
   * Explicitly lists providers known to fail or corrupt outputs in browser runtimes.
   */
  blockedProviders: ExecutionProvider[];
  approxDownloadMb: Partial<Record<ModelDtype, number>>;
  recommendedDtypeByProvider: Partial<Record<ExecutionProvider, ModelDtype>>;
}

export interface StrategySelection {
  modelId: SegmentationModelId;
  provider: ExecutionProvider;
  dtype: ModelDtype;
  matteProfile: MatteProfile;
  useChromaFusion: boolean;
  reason: string;
}

export interface RoutingDecision {
  analysis: ImageAnalysisCharacteristics;
  primary: StrategySelection;
  fallback: StrategySelection | null;
}

export interface MatteQualityMetrics {
  score: number; // 0..100
  foregroundRatio: number; // 0..1
  borderLeakageRatio: number; // 0..1
  interiorHoleRatio: number; // 0..1
  haloAnomalyScore: number; // 0..1 (high = bright boundary ring with hollow interior)
  componentCount: number;
  passed: boolean;
  warnings: string[];
}

export type BgStage =
  | "preparing"
  | "analysing"
  | "loading-model"
  | "segmenting"
  | "refining-matte"
  | "checking-quality"
  | "compositing"
  | "encoding"
  | "completed";

export interface BackgroundRemovalDiagnostics {
  modelId: SegmentationModelId;
  provider: ExecutionProvider;
  dtype: ModelDtype;
  matteProfile: MatteProfile;
  category: SubjectCategory;
  backdropType: UniformBackdropType;
  dominantBorderRgb?: [number, number, number];
  retriedWithFallback: boolean;
  qualityScore: number;
  durationMs: number;
  warnings: string[];
  refinePass?: number;
}

export interface BackgroundRemovalRunOptions {
  targetFormat: ImageTargetFormat;
  quality: number;
  lossless: boolean;
  backgroundFill: BackgroundFillMode;
  backgroundColor: string;
  resizeWidth?: number;
  resizeHeight?: number;
  resizeMode: "original" | "dimensions" | "percentage";
  percentage: number;
  keepAspectRatio: boolean;
  preventUpscale: boolean;
  fitMode: "contain" | "stretch";
  sourceFormat: ImageFormat;
  sanitizedName: string;
  device: DeviceCapabilityInput;
}
