import { describe, expect, it } from "vitest";
import { computeFrameGeometry, FRAME_ASPECT_PRESETS } from "@/lib/media/frameTransform";
import {
  chainPipelineSteps,
  runComposableStepSequence,
  type PipelineStep,
} from "@/lib/pipeline/pipelineComposer";
import {
  computeExtractionTimestamps,
  formatFrameFilename,
} from "./services/frameExtractorEngine";

describe("Frame Transform Geometry & Presets", () => {
  it("converts a 3:5 vertical video (300x500) to a centered 1:1 perfect square", () => {
    const geom = computeFrameGeometry(300, 500, {
      preset: "square",
      fitMode: "crop",
      maxEdgePx: null,
      focusX: 0.5,
      focusY: 0.5,
    });
    expect(geom).toEqual({
      outputWidth: 300,
      outputHeight: 300,
      srcX: 0,
      srcY: 100,
      srcWidth: 300,
      srcHeight: 300,
      dstX: 0,
      dstY: 0,
      dstWidth: 300,
      dstHeight: 300,
    });
  });

  it("shifts crop window according to vertical focus alignment", () => {
    const topCrop = computeFrameGeometry(300, 500, {
      preset: "square",
      fitMode: "crop",
      maxEdgePx: null,
      focusX: 0.5,
      focusY: 0,
    });
    const bottomCrop = computeFrameGeometry(300, 500, {
      preset: "square",
      fitMode: "crop",
      maxEdgePx: null,
      focusX: 0.5,
      focusY: 1,
    });
    expect(topCrop.srcY).toBe(0);
    expect(bottomCrop.srcY).toBe(200);
  });

  it("supports semi-vertical (4:5), banner (3:1), and custom frames with maxEdge ceiling", () => {
    expect(FRAME_ASPECT_PRESETS.map((p) => p.id)).toContain("semi-vertical");
    expect(FRAME_ASPECT_PRESETS.map((p) => p.id)).toContain("banner");

    const banner = computeFrameGeometry(1200, 900, {
      preset: "banner",
      fitMode: "crop",
      maxEdgePx: null,
      focusX: 0.5,
      focusY: 0.5,
    });
    expect(banner.outputWidth).toBe(1200);
    expect(banner.outputHeight).toBe(400);

    const capped = computeFrameGeometry(1920, 1080, {
      preset: "horizontal",
      fitMode: "crop",
      maxEdgePx: 720,
      focusX: 0.5,
      focusY: 0.5,
    });
    expect(capped.outputWidth).toBe(720);
    expect(capped.outputHeight).toBe(405);

    const customContain = computeFrameGeometry(1920, 1080, {
      preset: "custom",
      fitMode: "contain",
      customWidth: 800,
      customHeight: 800,
      maxEdgePx: null,
      focusX: 0.5,
      focusY: 0.5,
    });
    expect(customContain.outputWidth).toBe(800);
    expect(customContain.outputHeight).toBe(800);
    expect(customContain.dstWidth).toBe(800);
    expect(customContain.dstHeight).toBe(450);
    expect(customContain.dstY).toBe(175);
  });
});

describe("Extraction Schedule & Naming", () => {
  it("computes evenly spaced FPS timestamps bounded cleanly to duration and cap", () => {
    const stamps = computeExtractionTimestamps(2.0, {
      cadenceMode: "fps",
      framesPerSecond: 2,
      startSec: 0,
      endSec: 2,
      currentTimestampSec: 0,
      maxFramesLimit: 50,
    });
    expect(stamps.length).toBe(5); // 0, 0.5, 1.0, 1.5, clamped ~1.995

    const capped = computeExtractionTimestamps(120, {
      cadenceMode: "fps",
      framesPerSecond: 10,
      startSec: 0,
      endSec: 120,
      currentTimestampSec: 0,
      maxFramesLimit: 12,
    });
    expect(capped.length).toBe(12);
  });

  it("computes single-frame timestamp and sanitized output filenames", () => {
    const one = computeExtractionTimestamps(10, {
      cadenceMode: "single-frame",
      framesPerSecond: 1,
      startSec: 0,
      endSec: 10,
      currentTimestampSec: 3.45,
      maxFramesLimit: 20,
    });
    expect(one).toEqual([3.45]);

    expect(formatFrameFilename("my clip (final).mp4", 7, 1.5, "jpeg")).toBe(
      "my clip (final)_frame-0007_1-50s.jpg"
    );
    expect(formatFrameFilename("../bad:name?.mp4", 2, 0.25, "webp")).toBe(
      "bad_name__frame-0002_0-25s.webp"
    );
  });
});

describe("Composable Feature Pipeline Composer", () => {
  it("chains independent feature steps together and propagates cancellation cleanly", async () => {
    const doubleStep: PipelineStep<number, number> = {
      id: "double",
      label: "Double Value",
      async execute(input) {
        return input * 2;
      },
    };
    const addFiveStep: PipelineStep<number, number> = {
      id: "add-five",
      label: "Add Five",
      async execute(input) {
        return input + 5;
      },
    };
    const stringifyStep: PipelineStep<number, string> = {
      id: "format",
      label: "Format Output",
      async execute(input) {
        return `frame:${input}`;
      },
    };

    const ac = new AbortController();
    const numericResult = await runComposableStepSequence(
      10,
      [doubleStep, addFiveStep],
      { signal: ac.signal }
    );
    expect(numericResult).toBe(25);

    const composite = chainPipelineSteps(addFiveStep, stringifyStep);
    await expect(composite.execute(numericResult, { signal: ac.signal })).resolves.toBe(
      "frame:30"
    );

    ac.abort();
    await expect(composite.execute(1, { signal: ac.signal })).rejects.toThrow("Pipeline aborted");
  });
});
