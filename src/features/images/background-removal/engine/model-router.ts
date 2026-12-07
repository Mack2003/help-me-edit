import type {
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
 * Users never choose models; this router adapts transparently to content and GPU state.
 */
export function routeBackgroundRemovalStrategy(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  device: DeviceCapabilityInput
): RoutingDecision {
  const analysis = analyseImageCharacteristics(rgba, width, height);
  const { suspectedCategory, borderUniformity, backdropType, fgBgSeparation } = analysis;

  const hasUniformBackdrop = borderUniformity >= 0.86 && backdropType !== "none";
  const hasChromaKeyStrength =
    hasUniformBackdrop &&
    (backdropType === "green-screen" ||
      backdropType === "blue-screen" ||
      backdropType === "white" ||
      backdropType === "black") &&
    fgBgSeparation >= 0.12;

  const matteProfile = selectMatteProfile(suspectedCategory, hasChromaKeyStrength);
  const lowMemoryDevice =
    device.deviceMemoryGb !== null && device.deviceMemoryGb > 0 && device.deviceMemoryGb < 4;

  const isPortraitLike =
    suspectedCategory === "human-portrait" || suspectedCategory === "full-body-human";

  let primary: StrategySelection;
  let fallback: StrategySelection | null;

  if (device.webGpu && !lowMemoryDevice) {
    // Verified fast & general high-resolution engine on WebGPU (3.7-5.2s @ 1024x1024)
    primary = {
      modelId: "ormbg",
      provider: "webgpu",
      dtype: "fp16",
      matteProfile,
      useChromaFusion: hasChromaKeyStrength,
      reason: `WebGPU available: ORMBG (fp16 1024px) selected for ${suspectedCategory}.`,
    };
    fallback = isPortraitLike
      ? {
          modelId: "modnet",
          provider: "wasm",
          dtype: "fp32",
          matteProfile: "portrait-soft",
          useChromaFusion: hasChromaKeyStrength,
          reason: "Portrait WASM fallback using MODNet (fp32).",
        }
      : {
          modelId: "ormbg",
          provider: "wasm",
          dtype: "fp32",
          matteProfile,
          useChromaFusion: hasChromaKeyStrength,
          reason: "General WASM fallback using ORMBG (fp32).",
        };
  } else if (hasChromaKeyStrength) {
    // WebGPU unavailable + uniform backdrop -> instant border-protected chroma with MODNet fallback
    primary = {
      modelId: "chroma-only",
      provider: "cpu",
      dtype: "fp32",
      matteProfile: "chroma-assisted",
      useChromaFusion: true,
      reason: `WASM-only device with uniform ${backdropType} backdrop: instant chroma with foreground protection.`,
    };
    fallback = {
      modelId: "modnet",
      provider: "wasm",
      dtype: "fp32",
      matteProfile,
      useChromaFusion: true,
      reason: "Lightweight MODNet WASM fallback (24.7 MB).",
    };
  } else {
    // WebGPU unavailable + complex/portrait scene -> lightweight MODNet WASM (~2.4s) avoids 168MB ORMBG CPU stall
    primary = {
      modelId: "modnet",
      provider: "wasm",
      dtype: "fp32",
      matteProfile: isPortraitLike ? "portrait-soft" : matteProfile,
      useChromaFusion: hasUniformBackdrop,
      reason: `WASM-only device: MODNet (24.7 MB fp32) selected for responsive segmentation.`,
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
      : null;
  }

  return {
    analysis,
    primary,
    fallback,
  };
}
