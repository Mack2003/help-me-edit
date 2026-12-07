import type { ExecutionProvider, ModelMetadata, SegmentationModelId } from "../types/background-removal";
import { MODEL_METADATA_MAP } from "./model-metadata";

/**
 * Central registry exposing verified permissive segmentation models and
 * execution-provider compatibility rules without hardcoding UI knowledge.
 */
export class ModelRegistry {
  private readonly entries = new Map<SegmentationModelId, ModelMetadata>();

  constructor(initial: Record<SegmentationModelId, ModelMetadata> = MODEL_METADATA_MAP) {
    for (const meta of Object.values(initial)) {
      this.entries.set(meta.id, meta);
    }
  }

  get(id: SegmentationModelId): ModelMetadata {
    const entry = this.entries.get(id);
    if (!entry) {
      throw new Error(`Unknown segmentation model: ${id}`);
    }
    return entry;
  }

  list(): ModelMetadata[] {
    return Array.from(this.entries.values());
  }

  isProviderCompatible(id: SegmentationModelId, provider: ExecutionProvider): boolean {
    const meta = this.get(id);
    return (
      !meta.blockedProviders.includes(provider) &&
      meta.supportedProviders.includes(provider)
    );
  }
}

export const defaultModelRegistry = new ModelRegistry();
