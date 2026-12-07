import { describe, expect, it } from "vitest";
import { DEFAULT_VIDEO_OPTIONS } from "@/features/videos/types";
import {
  buildVideoOutputFilename,
  resolveVideoDimensions,
  toEvenDimension,
} from "./videoGeometry";

describe("toEvenDimension", () => {
  it("snaps odd dimensions down to valid even integers >= 2", () => {
    expect(toEvenDimension(1920)).toBe(1920);
    expect(toEvenDimension(1079)).toBe(1078);
    expect(toEvenDimension(1)).toBe(2);
    expect(toEvenDimension(0)).toBe(2);
  });
});

describe("resolveVideoDimensions", () => {
  it("downscales 1080p to 720p while keeping even aspect-locked dimensions", () => {
    expect(
      resolveVideoDimensions(1920, 1080, {
        ...DEFAULT_VIDEO_OPTIONS,
        resolutionPreset: "720p",
      })
    ).toEqual({ width: 1280, height: 720, resized: true });
  });

  it("prevents upscaling 480p video when 1080p preset is selected", () => {
    expect(
      resolveVideoDimensions(854, 480, {
        ...DEFAULT_VIDEO_OPTIONS,
        resolutionPreset: "1080p",
        preventUpscale: true,
      })
    ).toEqual({ width: 854, height: 480, resized: false });
  });

  it("enforces even dimensions on custom odd inputs", () => {
    const res = resolveVideoDimensions(1280, 720, {
      ...DEFAULT_VIDEO_OPTIONS,
      resolutionPreset: "custom",
      customWidth: 641,
      customHeight: 361,
      keepAspectRatio: false,
    });
    expect(res.width % 2).toBe(0);
    expect(res.height % 2).toBe(0);
  });
});

describe("buildVideoOutputFilename", () => {
  it("appends -cutout for remove-bg mode", () => {
    expect(buildVideoOutputFilename("clip.mov", "mp4", "convert")).toBe("clip.mp4");
    expect(buildVideoOutputFilename("clip.mp4", "webm", "remove-bg")).toBe(
      "clip-cutout.webm"
    );
  });
});
