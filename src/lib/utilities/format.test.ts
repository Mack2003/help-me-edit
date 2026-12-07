import { describe, expect, it, vi } from "vitest";
import { formatBytes, formatDuration, formatSizeDelta } from "./format";
import { ObjectUrlRegistry } from "./urlRegistry";

describe("format utilities", () => {
  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1.00 KB");
    expect(formatBytes(4 * 1024 * 1024)).toBe("4.00 MB");
  });

  it("formats durations cleanly", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(75)).toBe("01:15");
    expect(formatDuration(3665)).toBe("01:01:05");
  });

  it("computes size deltas", () => {
    expect(formatSizeDelta(1000, 250)).toEqual({ percentChange: -75, label: "-75%" });
    expect(formatSizeDelta(1000, 1200)).toEqual({ percentChange: 20, label: "+20%" });
  });
});

describe("ObjectUrlRegistry", () => {
  it("tracks and revokes created object URLs", () => {
    let counter = 0;
    const createSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockImplementation(() => `blob:test-${++counter}`);
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const registry = new ObjectUrlRegistry();
    const u1 = registry.create(new Blob(["a"]));
    const u2 = registry.create(new Blob(["b"]));

    expect(registry.size).toBe(2);
    registry.revoke(u1);
    expect(registry.size).toBe(1);
    expect(revokeSpy).toHaveBeenCalledWith(u1);

    registry.revokeAll();
    expect(registry.size).toBe(0);
    expect(revokeSpy).toHaveBeenCalledWith(u2);

    createSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});
