import { beforeEach, describe, expect, it } from "vitest";
import { probeCapabilities, resetCapabilityCache } from "./probeCapabilities";

describe("probeCapabilities", () => {
  beforeEach(() => {
    resetCapabilityCache();
  });

  it("returns a well-formed capability profile in jsdom", async () => {
    const profile = await probeCapabilities();
    expect(typeof profile.webAssembly).toBe("boolean");
    expect(typeof profile.webWorkers).toBe("boolean");
    expect(typeof profile.webGpu).toBe("boolean");
    expect(typeof profile.webCodecsVideo).toBe("boolean");
    expect(typeof profile.crossOriginIsolated).toBe("boolean");
    expect(profile.hardwareConcurrency).toBeGreaterThanOrEqual(1);
  });
});
