import type {
  BackdropHint,
  DeviceCapabilityInput,
  MatteProfile,
  RoutingDecision,
  StrategySelection,
} from "../types/background-removal";
import { analyseImageCharacteristics } from "./image-analyser";

function selectMatteProfile(
  category: RoutingDecision["analysis"]["suspectedCategory"],
  hasStrongBackdrop: boolean
): MatteProfile {
  if (category === "human-portrait" || category === "full-body-human") {
    return "portrait-soft";
  }
  if (category === "cartoon-illustration") {
    return "illustration-sharp";
  }
  if (hasStrongBackdrop && category === "uniform-backdrop") {
    return "chroma-assisted";
  }
  if (category === "product-object") {
    return "product-crisp";
  }
  return "general-balanced";
}

/**
 * Automatically selects the best segmentation model, execution provider, precision,
 * matte refinement profile, and fallback strategy for a given image and device.
 *
 * Non-portrait general objects never route to portrait-only MODNet when ISNet
 * (Apache-2.0 general object model) or backdrop-protected strategies are available.
 */
export function routeBackgroundRemovalStrategy(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  device: DeviceCapabilityInput,
  backdropHint?: BackdropHint,
  refineMode = false
): RoutingDecision {
  const analysis = analyseImageCharacteristics(rgba, width, height, backdropHint);
  const { suspectedCategory, borderUniformity, backdropType, fgBgSeparation } = analysis;

  const isKeyedScreen = backdropType === "green-screen" || backdropType === "blue-screen";
  const hasUniformBackdrop =
    isKeyedScreen ||
    (borderUniformity >= 0.82 && backdropType !== "none") ||
    (analysis.borderInlierRatio >= 0.72 && analysis.borderInlierUniformity >= 0.84) ||
    Boolean(backdropHint && backdropHint.backdropType !== "none");
  const hasChromaKeyStrength =
    hasUniformBackdrop &&
    (isKeyedScreen ||
      backdropType === "white" ||
      backdropType === "black" ||
      Boolean(analysis.hasFineDetailSubject)) &&
    fgBgSeparation >= 0.08;

  const matteProfile = analysis.hasFineDetailSubject
    ? "illustration-sharp"
    : selectMatteProfile(suspectedCategory, hasChromaKeyStrength);
  const lowMemoryDevice =
    device.deviceMemoryGb !== null && device.deviceMemoryGb > 0 && device.deviceMemoryGb < 4;

  const isPortraitLike =
    suspectedCategory === "human-portrait" || suspectedCategory === "full-body-human";

  let primary: StrategySelection;
  let fallback: StrategySelection | null;

  if (analysis.hasFineDetailSubject) {
    primary = {
      modelId: "chroma-only",
      provider: "cpu",
      dtype: "fp32",
      matteProfile: "illustration-sharp",
      useChromaFusion: true,
      reason:
        "Fine text/detail page detected: local adaptive backdrop extraction with sharp stroke preservation.",
    };
    fallback = device.webGpu && !lowMemoryDevice
      ? {
          modelId: "ormbg",
          provider: "webgpu",
          dtype: "fp16",
          matteProfile: "illustration-sharp",
          useChromaFusion: true,
          reason: "WebGPU ORMBG fallback with chroma fusion.",
        }
      : null;
  } else if (device.webGpu && !lowMemoryDevice) {
    // Verified fast & general high-resolution engine on WebGPU (3.7-5.2s @ 1024x1024)
    primary = {
      modelId: "ormbg",
      provider: "webgpu",
      dtype: "fp16",
      matteProfile,
      useChromaFusion: hasChromaKeyStrength || hasUniformBackdrop,
      reason: `WebGPU available: ORMBG (fp16 1024px) selected for ${suspectedCategory}.`,
    };
    fallback = isPortraitLike
      ? {
          modelId: "modnet",
          provider: "wasm",
          dtype: "fp32",
          matteProfile: "portrait-soft",
          useChromaFusion: hasChromaKeyStrength || hasUniformBackdrop,
          reason: "Portrait WASM fallback using MODNet (fp32).",
        }
      : {
          modelId: "isnet",
          provider: "wasm",
          dtype: "q8",
          matteProfile,
          useChromaFusion: hasChromaKeyStrength || hasUniformBackdrop,
          reason: "General WASM fallback using Apache-2.0 ISNet (q8 44 MB).",
        };
  } else if (hasChromaKeyStrength) {
    // WebGPU unavailable + uniform/keyed backdrop -> spill-protected chroma (or ISNet first in deep refine) + fallback
    const prefersNeuralFirstInRefine = refineMode && !lowMemoryDevice;
    primary = prefersNeuralFirstInRefine
      ? {
          modelId: isPortraitLike ? "modnet" : "isnet",
          provider: "wasm",
          dtype: isPortraitLike ? "fp32" : "q8",
          matteProfile: isPortraitLike ? "portrait-soft" : "product-crisp",
          useChromaFusion: true,
          reason: `Deep refine pass on ${backdropType}: neural segmentation fused with spill-protected chroma.`,
        }
      : {
          modelId: "chroma-only",
          provider: "cpu",
          dtype: "fp32",
          matteProfile: "chroma-assisted",
          useChromaFusion: true,
          reason: `WASM-only device with uniform ${backdropType} backdrop: spill-safe chroma with object protection.`,
        };
    fallback = prefersNeuralFirstInRefine
      ? {
          modelId: "chroma-only",
          provider: "cpu",
          dtype: "fp32",
          matteProfile: "chroma-assisted",
          useChromaFusion: true,
          reason: "Local spill-safe chroma refinement fallback.",
        }
      : isPortraitLike
        ? {
            modelId: "modnet",
            provider: "wasm",
            dtype: "fp32",
            matteProfile: "portrait-soft",
            useChromaFusion: true,
            reason: "Lightweight MODNet WASM portrait fallback (24.7 MB).",
          }
        : {
            modelId: "isnet",
            provider: "wasm",
            dtype: "q8",
            matteProfile,
            useChromaFusion: true,
            reason: "Apache-2.0 ISNet (q8 44 MB) general object fallback.",
          };
  } else if (isPortraitLike) {
    // Human portraits on WASM-only devices use fast portrait MODNet (24.7 MB)
    primary = {
      modelId: "modnet",
      provider: "wasm",
      dtype: "fp32",
      matteProfile: "portrait-soft",
      useChromaFusion: hasUniformBackdrop,
      reason: "WASM-only device with human portrait: MODNet (24.7 MB fp32) selected.",
    };
    fallback = hasUniformBackdrop
      ? {
          modelId: "chroma-only",
          provider: "cpu",
          dtype: "fp32",
          matteProfile: "chroma-assisted",
          useChromaFusion: true,
          reason: "Uniform backdrop chroma fallback.",
        }
      : {
          modelId: "isnet",
          provider: "wasm",
          dtype: "q8",
          matteProfile: "general-balanced",
          useChromaFusion: hasUniformBackdrop,
          reason: "General ISNet (q8) fallback.",
        };
  } else {
    // Non-portrait general / multi-tone objects on WASM-only devices use Apache-2.0 ISNet (q8)
    primary = {
      modelId: "isnet",
      provider: "wasm",
      dtype: "q8",
      matteProfile,
      useChromaFusion: hasUniformBackdrop,
      reason: "WASM-only device with general/multi-tone object: Apache-2.0 ISNet (q8 44 MB) selected.",
    };
    fallback = hasUniformBackdrop
      ? {
          modelId: "chroma-only",
          provider: "cpu",
          dtype: "fp32",
          matteProfile: "chroma-assisted",
          useChromaFusion: true,
          reason: "Uniform backdrop chroma fallback.",
        }
      : {
          modelId: "ormbg",
          provider: "wasm",
          dtype: "fp32",
          matteProfile,
          useChromaFusion: hasUniformBackdrop,
          reason: "General ORMBG (fp32) WASM fallback.",
        };
  }

  return {
    analysis,
    primary,
    fallback,
  };
}
