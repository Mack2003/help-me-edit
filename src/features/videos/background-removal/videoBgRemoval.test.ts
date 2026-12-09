import { describe, expect, it } from "vitest";
import { extractNormalizedLuma } from "@/lib/background-removal/maskMath";
import { buildSoftAlphaMatte } from "./engine/alphaMattingEngine";
import { detectVideoBackground } from "./engine/backgroundDetector";
import { applyOwnershipProtectedChromaKey } from "./engine/chromaKeyEngine";
import { applyBoundaryColorDespill } from "./engine/colorDespillEngine";
import { refineAndStabilizeEdges } from "./engine/edgeRefinementEngine";
import {
  applyForegroundSelectionOverrides,
  detectForegroundObjects,
} from "./engine/foregroundDetector";
import { trackMaskAcrossFrames } from "./engine/objectTracker";
import { computeBorderSalientFallbackMask } from "./engine/segmentationEngine";
import { resolveVideoExportTarget } from "./engine/videoExportEngine";
import { createInitialTrackingState, processVideoFrame } from "./engine/videoFrameProcessor";
import { DEFAULT_VIDEO_BG_CONTROLS } from "./types/videoBg";

function makeCanvasRgba(
  w: number,
  h: number,
  painter: (x: number, y: number) => [number, number, number]
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = painter(x, y);
      const p = (y * w + x) * 4;
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = 255;
    }
  }
  return out;
}

describe("Video Background Removal — Ownership, Chroma Key, Tracking & Matte Suite", () => {
  it("Test 1: keeps Red Apple intact on Green Screen and removes green background", () => {
    const w = 96;
    const h = 96;
    const rgba = makeCanvasRgba(w, h, (x, y) => {
      const d = Math.hypot(x - 48, y - 48);
      return d <= 20 ? [220, 38, 38] : [24, 184, 50];
    });
    const bg = detectVideoBackground([rgba], w, h);
    expect(bg.backgroundType).toBe("green-screen");
    expect(bg.recommendedMethod).toBe("chroma-key");

    const owner = computeBorderSalientFallbackMask(rgba, w, h);
    const alpha = applyOwnershipProtectedChromaKey(rgba, owner, w, h, {
      targetColorMode: "auto",
      detectedBgRgb: bg.dominantRgb,
      customHex: bg.dominantHex,
      tolerance: 44,
      softness: 28,
      lightingVariation: bg.lightingVariation,
    });

    expect(alpha[48 * w + 48]).toBe(1);
    expect(alpha[4 * w + 4]).toBe(0);
  });

  it("Test 2 & 3: preserves Green Object & Green Leaves belonging to foreground on Green Screen", () => {
    const w = 96;
    const h = 96;
    // Red apple body + green leaf matching chroma hue inside protected foreground ownership
    const rgba = makeCanvasRgba(w, h, (x, y) => {
      const inApple = Math.hypot(x - 48, y - 54) <= 18;
      const inLeaf = x >= 44 && x <= 60 && y >= 26 && y <= 36;
      if (inApple) return [218, 36, 36];
      if (inLeaf) return [24, 182, 50]; // IDENTICAL green to screen!
      return [24, 184, 50];
    });

    // Establish semantic/object ownership mask covering BOTH apple AND green leaf
    const ownershipMask = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const inApple = Math.hypot(x - 48, y - 54) <= 18;
        const inLeaf = x >= 44 && x <= 60 && y >= 26 && y <= 36;
        if (inApple || inLeaf) ownershipMask[y * w + x] = 0.96;
      }
    }

    const alpha = applyOwnershipProtectedChromaKey(rgba, ownershipMask, w, h, {
      targetColorMode: "green",
      detectedBgRgb: [24, 184, 50],
      customHex: "#18b832",
      tolerance: 65,
      softness: 30,
      lightingVariation: 0.1,
    });

    // Green leaf pixel inside object ownership MUST stay 100% opaque (1.0)
    expect(alpha[31 * w + 52]).toBe(1);
    // Red apple interior MUST stay 1.0
    expect(alpha[54 * w + 48]).toBe(1);
    // Green screen outside ownership MUST become 0.0
    expect(alpha[5 * w + 5]).toBe(0);
  });

  it("Test 4: protects Red Object on Red Background when ownership mask owns the object", () => {
    const w = 80;
    const h = 80;
    const rgba = makeCanvasRgba(w, h, () => [205, 32, 32]);
    const ownership = new Float32Array(w * h);
    for (let y = 24; y < 56; y++) {
      for (let x = 24; x < 56; x++) {
        ownership[y * w + x] = 0.92;
      }
    }

    const alpha = applyOwnershipProtectedChromaKey(rgba, ownership, w, h, {
      targetColorMode: "custom",
      detectedBgRgb: [205, 32, 32],
      customHex: "#cd2020",
      tolerance: 70,
      softness: 20,
      lightingVariation: 0.05,
    });

    expect(alpha[40 * w + 40]).toBe(1);
    expect(alpha[5 * w + 5]).toBe(0);
  });

  it("Test 5: detects uneven lighting on shadowed green screen and keys both light & dark corners", () => {
    const w = 96;
    const h = 96;
    const rgba = makeCanvasRgba(w, h, (x, y) => {
      if (Math.hypot(x - 48, y - 48) <= 18) return [215, 42, 42];
      // Strong brightness gradient left-to-right (shadowed left side vs bright right side)
      const factor = 0.45 + (x / w) * 0.55;
      return [
        Math.round(20 * factor),
        Math.round(190 * factor),
        Math.round(45 * factor),
      ];
    });

    const bg = detectVideoBackground([rgba], w, h);
    expect(bg.backgroundType).toBe("green-screen");
    expect(bg.lightingVariation).toBeGreaterThan(0.2);

    const ownership = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (Math.hypot(x - 48, y - 48) <= 18) ownership[y * w + x] = 1;
      }
    }

    const alpha = applyOwnershipProtectedChromaKey(rgba, ownership, w, h, {
      targetColorMode: "auto",
      detectedBgRgb: bg.dominantRgb,
      customHex: bg.dominantHex,
      tolerance: 45,
      softness: 30,
      lightingVariation: bg.lightingVariation,
    });

    // Both shadowed left corner & bright right corner green pixels become 0
    expect(alpha[6 * w + 6]).toBe(0);
    expect(alpha[6 * w + (w - 6)]).toBe(0);
    // Apple intact
    expect(alpha[48 * w + 48]).toBe(1);
  });

  it("Test 6: ObjectTracker tracks moving foreground object shift cleanly without losing silhouette", () => {
    const w = 96;
    const h = 96;
    const frame1 = makeCanvasRgba(w, h, (x, y) =>
      Math.hypot(x - 40, y - 48) <= 14 ? [220, 40, 40] : [20, 175, 45]
    );
    const frame2 = makeCanvasRgba(w, h, (x, y) =>
      Math.hypot(x - 49, y - 44) <= 14 ? [220, 40, 40] : [20, 175, 45]
    );

    const mask1 = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (Math.hypot(x - 40, y - 48) <= 14) mask1[y * w + x] = 1;
      }
    }

    const luma1 = extractNormalizedLuma(frame1, w, h);
    const luma2 = extractNormalizedLuma(frame2, w, h);
    const state = createInitialTrackingState();
    const res = trackMaskAcrossFrames(luma1, luma2, mask1, w, h, state, "balanced");

    // Shifted center (49, 44) should now be tracked as foreground, old left tail (28, 48) cleared
    expect(res.warpedMask[44 * w + 49]).toBe(1);
    expect(res.warpedMask[48 * w + 28]).toBe(0);
  });

  it("Test 6b: zeroes trailing background immediately when moving object shrinks, changes shape, or moves across similar luma", () => {
    const w = 96;
    const h = 96;
    // Matched-brightness red object (R=200,G=48,B=48, luma~0.35) moving over matched-brightness green (R=35,G=135,B=48, luma~0.35)
    const frame1 = makeCanvasRgba(w, h, (x, y) =>
      Math.hypot(x - 36, y - 48) <= 20 ? [200, 48, 48] : [35, 135, 48]
    );
    // Moves +16px right AND shrinks radius 20 -> 14 (simulating rotation/deformation)
    const frame2 = makeCanvasRgba(w, h, (x, y) =>
      Math.hypot(x - 52, y - 48) <= 14 ? [200, 48, 48] : [35, 135, 48]
    );

    const mask1 = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (Math.hypot(x - 36, y - 48) <= 20) mask1[y * w + x] = 1;
      }
    }

    const luma1 = extractNormalizedLuma(frame1, w, h);
    const luma2 = extractNormalizedLuma(frame2, w, h);
    const state = createInitialTrackingState();
    state.prevMask = mask1;
    state.prevLuma = luma1;
    state.prevRgba = frame1;

    const tracked = trackMaskAcrossFrames(
      luma1,
      luma2,
      mask1,
      w,
      h,
      state,
      "balanced",
      frame1,
      frame2
    );

    // Trailing vacated edge at (34, 48) (distance 18 from new center, green in frame 2) MUST be pruned to 0 (zero trail!)
    expect(tracked.warpedMask[48 * w + 34]).toBe(0);
    // New center (52, 48) stays intact
    expect(tracked.warpedMask[48 * w + 52]).toBe(1);

    // Also verify temporal edge refinement leaves zero ghost trail even at matched luma
    const matte = buildSoftAlphaMatte(tracked.warpedMask, frame2, w, h, 72);
    const stabilized = refineAndStabilizeEdges(matte.alpha, matte.trimapCore, w, h, {
      featherStrength: 20,
      prevEdgeAlpha: mask1,
      prevLuma: luma1,
      currLuma: luma2,
      prevRgba: frame1,
      currRgba: frame2,
    });
    expect(stabilized[48 * w + 34]).toBe(0);
    expect(stabilized[48 * w + 52]).toBe(1);
  });

  it("Test 7: ForegroundDetector isolates multiple distinct objects and supports selective keeping", () => {
    const w = 100;
    const h = 80;
    const prob = new Float32Array(w * h);
    // Object A on left
    for (let y = 20; y < 55; y++) {
      for (let x = 15; x < 38; x++) prob[y * w + x] = 0.95;
    }
    // Object B on right
    for (let y = 25; y < 60; y++) {
      for (let x = 62; x < 86; x++) prob[y * w + x] = 0.95;
    }

    const detected = detectForegroundObjects(prob, w, h);
    expect(detected.objectCount).toBe(2);
    expect(detected.candidates.length).toBe(2);

    const firstId = detected.candidates[0]!.id;
    const secondId = detected.candidates[1]!.id;
    const onlySecond = applyForegroundSelectionOverrides(prob, w, h, {
      selectedObjectIds: [secondId],
    });
    const c1 = detected.candidates[0]!.centroid;
    const c2 = detected.candidates[1]!.centroid;
    expect(onlySecond[c1.y * w + c1.x]).toBe(0);
    expect(onlySecond[c2.y * w + c2.x]).toBeGreaterThan(0.8);
    expect(firstId).not.toBe(secondId);
  });

  it("Test 8: detects complex textured scenes cleanly and recommends AI segmentation over Chroma Key", () => {
    const w = 96;
    const h = 96;
    const complexRgba = makeCanvasRgba(w, h, (x, y) => [
      (x * 17 + y * 9) % 240,
      (x * 7 + y * 23) % 220,
      (x * 13 + y * 19) % 250,
    ]);
    const bg = detectVideoBackground([complexRgba], w, h);
    expect(bg.backgroundType).toBe("complex");
    expect(bg.recommendedMethod).toBe("ai");
  });

  it("Test 9: produces continuous soft trimap edges & removes boundary green spill without changing interior greens", () => {
    const w = 64;
    const h = 64;
    const rgba = makeCanvasRgba(w, h, (x, y) => {
      const dist = Math.hypot(x - 32, y - 32);
      if (dist <= 12) return [35, 175, 45]; // Genuine interior green leaf color!
      if (dist <= 16) return [120, 210, 120]; // Reflected green spill rim
      return [24, 184, 50];
    });
    const raw = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - 32, y - 32);
        raw[y * w + x] = d <= 14 ? 1 : d <= 17 ? 0.45 : 0;
      }
    }

    const matte = buildSoftAlphaMatte(raw, rgba, w, h, 80);
    const refined = refineAndStabilizeEdges(matte.alpha, matte.trimapCore, w, h, {
      featherStrength: 20,
      prevEdgeAlpha: null,
      prevLuma: null,
      currLuma: matte.guideLuma,
    });

    // Rim pixel exhibits intermediate soft alpha in (0, 1)
    const rimVal = refined[32 * w + 47] ?? 0;
    expect(rimVal).toBeGreaterThan(0);
    expect(rimVal).toBeLessThan(1);

    const despilled = applyBoundaryColorDespill(
      rgba,
      refined,
      matte.trimapCore,
      w,
      h,
      "green-screen",
      85
    );

    // Interior green center pixel MUST keep exact original green RGB!
    const centerP = (32 * w + 32) * 4;
    expect(despilled[centerP]).toBe(35);
    expect(despilled[centerP + 1]).toBe(175);
    expect(despilled[centerP + 2]).toBe(45);

    // Reflected green boundary pixel G channel is suppressed cleanly
    const rimP = (32 * w + 47) * 4;
    expect(despilled[rimP + 1]!).toBeLessThan(rgba[rimP + 1]!);
  });

  it("Test 10: VideoExportEngine never exports opaque MP4 claiming alpha transparency", () => {
    expect(resolveVideoExportTarget("mp4", "transparent")).toEqual({
      format: "webm",
      keepAlpha: true,
    });
    expect(resolveVideoExportTarget("mkv", "transparent")).toEqual({
      format: "mkv",
      keepAlpha: true,
    });
    expect(resolveVideoExportTarget("mp4", "solid")).toEqual({
      format: "mp4",
      keepAlpha: false,
    });
  });

  it("Test 11: removes paper page background while keeping crisp 2px letters, i-dots, and hollow O-counters transparent", async () => {
    const w = 120;
    const h = 80;
    // Slightly shaded white/cream paper page (bright left [246,243,236] -> shaded right [214,210,202])
    const rgba = makeCanvasRgba(w, h, (x) => {
      const shade = Math.round((x / w) * 32);
      return [246 - shade, 243 - shade, 236 - shade];
    });
    const ink: [number, number, number] = [18, 20, 26];
    const paint = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = (y * w + x) * 4;
          rgba[p] = ink[0];
          rgba[p + 1] = ink[1];
          rgba[p + 2] = ink[2];
        }
      }
    };

    // Draw letter 'O' with 3px stroke & enclosed white counter (x:20..44, y:24..56)
    paint(20, 24, 44, 27);
    paint(20, 53, 44, 56);
    paint(20, 24, 23, 56);
    paint(41, 24, 44, 56);

    // Draw tiny dot on 'i' (3x3 px) and vertical stem (3px wide)
    paint(58, 24, 61, 27); // tiny dot!
    paint(58, 32, 61, 56); // stem

    // Draw thin letter 'H' (2px strokes)
    paint(72, 24, 74, 56);
    paint(86, 24, 88, 56);
    paint(72, 39, 88, 41);

    const bg = detectVideoBackground([rgba], w, h);
    expect(bg.hasFineDetailSubject).toBe(true);
    expect(bg.recommendedMethod).toBe("chroma-key");

    const processed = await processVideoFrame(
      rgba,
      w,
      h,
      bg,
      DEFAULT_VIDEO_BG_CONTROLS,
      createInitialTrackingState(),
      false
    );

    // Outer shaded page corners -> completely transparent (0)
    expect(processed.rgba[(4 * w + 4) * 4 + 3]).toBe(0);
    expect(processed.rgba[(4 * w + (w - 4)) * 4 + 3]).toBe(0);

    // Enclosed counter inside letter 'O' -> transparent (0), NOT plugged opaque!
    expect(processed.rgba[(40 * w + 32) * 4 + 3]).toBe(0);

    // Thin 'O' stroke, 3x3 'i' dot, and 2px 'H' crossbar stay completely solid & opaque (255)!
    expect(processed.rgba[(25 * w + 32) * 4 + 3]).toBe(255);
    expect(processed.rgba[(25 * w + 59) * 4 + 3]).toBe(255);
    expect(processed.rgba[(40 * w + 80) * 4 + 3]).toBe(255);
  });

  it("Test 12: locks interior body pixels to 100% opaque (alpha=1) without faded semi-transparency", () => {
    const w = 64;
    const h = 64;
    const rgba = makeCanvasRgba(w, h, (x, y) =>
      x >= 16 && x < 48 && y >= 16 && y < 48 ? [82, 110, 165] : [24, 184, 50]
    );
    // Simulate real neural output with typical 0.80..0.90 confidence across the body
    const rawMask = new Float32Array(w * h);
    for (let y = 16; y < 48; y++) {
      for (let x = 16; x < 48; x++) {
        rawMask[y * w + x] = 0.82;
      }
    }

    const matte = buildSoftAlphaMatte(rawMask, rgba, w, h, 72, false);
    const refined = refineAndStabilizeEdges(matte.alpha, matte.trimapCore, w, h, {
      featherStrength: 40,
      prevEdgeAlpha: null,
      prevLuma: null,
      currLuma: matte.guideLuma,
      currRgba: rgba,
    });

    // Body center & interior pixels MUST be strictly 1.0 (not 0.82 faded!)
    expect(refined[32 * w + 32]).toBe(1);
    expect(refined[24 * w + 24]).toBe(1);
    // Outside green corner MUST be 0
    expect(refined[4 * w + 4]).toBe(0);
  });

  it("Test 13: protects bright white flat surface with green light spill paired with gray base on green screen", async () => {
    const w = 96;
    const h = 96;
    const rgba = makeCanvasRgba(w, h, (x, y) => {
      // Multi-tone object: white flat surface catching green bounce + darker gray base
      if (x >= 20 && x < 76 && y >= 22 && y < 56) return [230, 248, 234];
      if (x >= 20 && x < 76 && y >= 56 && y < 78) return [86, 92, 100];
      return [24, 195, 48];
    });

    const bg = detectVideoBackground([rgba], w, h);
    expect(bg.backgroundType).toBe("green-screen");

    // Even if ownership mask drops on the white top (e.g., 0.25) while owning only the gray base (0.95),
    // spill-safe YCbCr keyer must never erase the white flat top!
    const lowWhiteOwnership = new Float32Array(w * h);
    for (let y = 56; y < 78; y++) {
      for (let x = 20; x < 76; x++) lowWhiteOwnership[y * w + x] = 0.95;
    }
    const alpha = applyOwnershipProtectedChromaKey(rgba, lowWhiteOwnership, w, h, {
      targetColorMode: "green",
      detectedBgRgb: bg.dominantRgb,
      customHex: bg.dominantHex,
      tolerance: 55,
      softness: 25,
      lightingVariation: bg.lightingVariation,
    });

    expect(alpha[36 * w + 48]).toBe(1); // white flat top stays 1.0
    expect(alpha[66 * w + 48]).toBe(1); // gray base stays 1.0
    expect(alpha[8 * w + 8]).toBe(0);   // green screen removed cleanly

    // Also verify full processVideoFrame roundtrip keeps white top + gray base at 255
    const processed = await processVideoFrame(
      rgba,
      w,
      h,
      bg,
      DEFAULT_VIDEO_BG_CONTROLS,
      createInitialTrackingState(),
      false
    );
    expect(processed.rgba[(36 * w + 48) * 4 + 3]).toBe(255);
    expect(processed.rgba[(66 * w + 48) * 4 + 3]).toBe(255);
    expect(processed.rgba[(8 * w + 8) * 4 + 3]).toBe(0);
  });
});
