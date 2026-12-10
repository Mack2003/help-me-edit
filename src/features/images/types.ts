import type { BackdropHint } from "@/features/images/background-removal/types/background-removal";
import type { ImageFormat } from "@/types/media";

export type ImageTargetFormat = Exclude<ImageFormat, "gif">;
export type ImageOperationMode = "convert" | "remove-bg";
export type ImagePreset = "balanced" | "smallest" | "high-quality" | "lossless";
export type ImageResizeMode = "original" | "dimensions" | "percentage";
export type ImageFitMode = "contain" | "stretch";
export type BackgroundFillMode = "transparent" | "solid";

export interface ImageJobOptions {
  mode: ImageOperationMode;
  targetFormat: ImageTargetFormat;
  preset: ImagePreset;
  quality: number; // 1..100
  lossless: boolean;
  resizeMode: ImageResizeMode;
  width?: number;
  height?: number;
  percentage: number; // 10..200
  keepAspectRatio: boolean;
  preventUpscale: boolean;
  fitMode: ImageFitMode;
  backgroundFill: BackgroundFillMode;
  backgroundColor: string; // hex e.g. #ffffff
  backdropHint?: BackdropHint;
  refineMode?: boolean;
  refinePass?: number;
}

export const DEFAULT_IMAGE_OPTIONS: ImageJobOptions = {
  mode: "convert",
  targetFormat: "webp",
  preset: "balanced",
  quality: 82,
  lossless: false,
  resizeMode: "original",
  percentage: 100,
  keepAspectRatio: true,
  preventUpscale: true,
  fitMode: "contain",
  backgroundFill: "transparent",
  backgroundColor: "#ffffff",
};

export interface ImageWorkerPayload {
  file: File;
  sourceFormat: ImageFormat;
  sanitizedName: string;
  options: ImageJobOptions;
  preferWebGpu: boolean;
}

export interface ImageWorkerResult {
  buffer: ArrayBuffer;
  outputFormat: ImageTargetFormat;
  outputMime: string;
  outputName: string;
  width: number;
  height: number;
  alphaMaskBuffer?: ArrayBuffer;
  maskWidth?: number;
  maskHeight?: number;
  diagnostics?: {
    modelId: string;
    provider: string;
    dtype: string;
    matteProfile: string;
    category: string;
    backdropType: string;
    dominantBorderRgb?: [number, number, number];
    retriedWithFallback: boolean;
    qualityScore: number;
    durationMs: number;
    warnings: string[];
  };
}
