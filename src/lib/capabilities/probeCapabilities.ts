import type { CapabilityProfile } from "@/types/media";

let cachedProfile: CapabilityProfile | null = null;

function probeWebGl2(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    return Boolean(gl);
  } catch {
    return false;
  }
}

/**
 * Probes browser hardware and media processing capabilities once and caches the result.
 * Safe to call in SSR environments (returns conservative false flags when window is absent).
 */
export async function probeCapabilities(forceRefresh = false): Promise<CapabilityProfile> {
  if (cachedProfile && !forceRefresh) {
    return cachedProfile;
  }

  if (typeof window === "undefined") {
    return {
      webAssembly: false,
      webWorkers: false,
      offscreenCanvas: false,
      webGpu: false,
      webGl2: false,
      webCodecsVideo: false,
      webCodecsAudio: false,
      sharedArrayBuffer: false,
      crossOriginIsolated: false,
      hardwareConcurrency: 2,
      deviceMemoryGb: null,
    };
  }

  let webGpu = false;
  try {
    const gpuNavigator = navigator as Navigator & {
      gpu?: { requestAdapter?: () => Promise<unknown | null> };
    };
    if (gpuNavigator.gpu?.requestAdapter) {
      const adapter = await gpuNavigator.gpu.requestAdapter();
      webGpu = Boolean(adapter);
    }
  } catch {
    webGpu = false;
  }

  const navWithMemory = navigator as Navigator & { deviceMemory?: number };

  const profile: CapabilityProfile = {
    webAssembly: typeof WebAssembly !== "undefined",
    webWorkers: typeof Worker !== "undefined",
    offscreenCanvas: typeof OffscreenCanvas !== "undefined",
    webGpu,
    webGl2: probeWebGl2(),
    webCodecsVideo:
      typeof VideoDecoder !== "undefined" && typeof VideoEncoder !== "undefined",
    webCodecsAudio:
      typeof AudioDecoder !== "undefined" && typeof AudioEncoder !== "undefined",
    sharedArrayBuffer: typeof SharedArrayBuffer !== "undefined",
    crossOriginIsolated: Boolean(window.crossOriginIsolated),
    hardwareConcurrency: navigator.hardwareConcurrency || 2,
    deviceMemoryGb:
      typeof navWithMemory.deviceMemory === "number"
        ? navWithMemory.deviceMemory
        : null,
  };

  cachedProfile = profile;
  return profile;
}

export function resetCapabilityCache(): void {
  cachedProfile = null;
}
