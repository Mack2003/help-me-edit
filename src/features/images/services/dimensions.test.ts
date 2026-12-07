import { describe, expect, it } from "vitest";
import { DEFAULT_IMAGE_OPTIONS } from "@/features/images/types";
import { buildOutputFilename, resolveTargetDimensions } from "./dimensions";

describe("resolveTargetDimensions", () => {
  it("preserves original dimensions when resizeMode is original", () => {
    expect(resolveTargetDimensions(1920, 1080, DEFAULT_IMAGE_OPTIONS)).toEqual({
      width: 1920,
      height: 1080,
      resized: false,
    });
  });

  it("scales proportionally by percentage and respects preventUpscale", () => {
    expect(
      resolveTargetDimensions(1000, 500, {
        ...DEFAULT_IMAGE_OPTIONS,
        resizeMode: "percentage",
        percentage: 50,
      })
    ).toEqual({ width: 500, height: 250, resized: true });

    expect(
      resolveTargetDimensions(1000, 500, {
        ...DEFAULT_IMAGE_OPTIONS,
        resizeMode: "percentage",
        percentage: 150,
        preventUpscale: true,
      })
    ).toEqual({ width: 1000, height: 500, resized: false });
  });

  it("computes aspect-locked contain dimensions", () => {
    expect(
      resolveTargetDimensions(1600, 900, {
        ...DEFAULT_IMAGE_OPTIONS,
        resizeMode: "dimensions",
        width: 800,
        height: 800,
        fitMode: "contain",
        keepAspectRatio: true,
      })
    ).toEqual({ width: 800, height: 450, resized: true });
  });
});

describe("buildOutputFilename", () => {
  it("normalizes jpeg extension and appends -cutout for remove-bg", () => {
    expect(buildOutputFilename("camera.png", "jpeg", "convert")).toBe("camera.jpg");
    expect(buildOutputFilename("portrait.jpg", "png", "remove-bg")).toBe(
      "portrait-cutout.png"
    );
  });
});
