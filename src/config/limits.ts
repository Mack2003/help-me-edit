import type { MediaKind, WorkloadTier } from "@/types/media";

/**
 * Header slice size (bytes) sufficient for magic-byte & ISOBMFF/RIFF inspection.
 */
export const MAGIC_BYTE_HEADER_BYTES = 4100;

/**
 * Safety ceilings to prevent memory exhaustion / decompression bombs in browser tabs.
 */
export const FILE_SIZE_LIMITS_BYTES: Record<MediaKind, number> = {
  image: 100 * 1024 * 1024, // 100 MB per image
  audio: 500 * 1024 * 1024, // 500 MB per audio file
  video: 2 * 1024 * 1024 * 1024, // 2 GB per video file
};

export const MAX_IMAGE_DIMENSION_PX = 16384;
export const MAX_IMAGE_MEGAPIXELS = 100; // 100 MP ceiling

/**
 * Bounded queue concurrency rules calibrated by workload tier.
 */
export const DEFAULT_CONCURRENCY_BY_TIER: Record<WorkloadTier, number> = {
  heavy: 1,
  medium: 1,
  light: 4,
};

/**
 * Minimum interval between worker progress UI updates to avoid render saturation.
 */
export const PROGRESS_THROTTLE_MS = 100;
export const PROGRESS_MIN_DELTA = 2;

export function getRecommendedLightConcurrency(hardwareConcurrency: number): number {
  const safeCores = Number.isFinite(hardwareConcurrency) && hardwareConcurrency > 0
    ? Math.floor(hardwareConcurrency)
    : 2;
  return Math.min(DEFAULT_CONCURRENCY_BY_TIER.light, Math.max(1, safeCores - 1));
}
