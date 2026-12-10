import { describe, expect, it } from "vitest";
import { executeBackgroundRemovalPipeline } from "./engine/background-removal-manager";
import {
  computeChromaKeyMask,
  fuseSegmentationWithChroma,
} from "./engine/chroma-key-engine";
import { compositeRgbaWithMask } from "./engine/compositor";
import { analyseImageCharacteristics } from "./engine/image-analyser";
import { refineAlphaMatte } from "./engine/matte-refinement";
import { routeBackgroundRemovalStrategy } from "./engine/model-router";
import { assessMatteQuality } from "./engine/quality-assessor";
import { defaultModelRegistry } from "./models/model-registry";
import {
  computeLetterboxGeometry,
  prepareNormalizedTensorCHW,
  unpadAndResizeMask,
} from "./utils/image-preprocessing";
import {
  analyzePreCutoutAlpha,
  buildRefinedMaskFromExistingCutout,
  fillSmallInteriorHoles,
  isConfirmedBackdropColor,
  peelExteriorScreenHalo,
  refineCutoutWithBrushAndAutoScan,
  removeSmallForegroundIslands,
  smartRestoreFromOriginalWithBrush,
} from "./utils/mask-processing";

function makeSolidImage(
  width: number,
  height: number,
  bg: [number, number, number],
  box?: { x0: number; y0: number; x1: number; y1: number; fg: [number, number, number] }
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const inBox =
        box && x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1;
      const c = inBox ? box.fg : bg;
      data[p] = c[0];
      data[p + 1] = c[1];
      data[p + 2] = c[2];
      data[p + 3] = 255;
    }
  }
  return data;
}

describe("background-removal model registry & routing", () => {
  it("explicitly blocks MODNet from running on WebGPU due to verified corruption", () => {
    expect(defaultModelRegistry.isProviderCompatible("modnet", "webgpu")).toBe(false);
    expect(defaultModelRegistry.isProviderCompatible("modnet", "wasm")).toBe(true);
    expect(defaultModelRegistry.isProviderCompatible("ormbg", "webgpu")).toBe(true);
    expect(defaultModelRegistry.isProviderCompatible("ormbg", "wasm")).toBe(true);
  });

  it("routes WebGPU desktops to ormbg fp16 and low-RAM/WASM portraits to modnet wasm", () => {
    const portraitLike = makeSolidImage(
      128,
      128,
      [210, 204, 195],
      { x0: 32, y0: 20, x1: 96, y1: 120, fg: [220, 155, 120] } // skin-like center
    );

    const gpuDecision = routeBackgroundRemovalStrategy(portraitLike, 128, 128, {
      webGpu: true,
      deviceMemoryGb: 8,
      hardwareConcurrency: 8,
      crossOriginIsolated: true,
    });
    expect(gpuDecision.primary.modelId).toBe("ormbg");
    expect(gpuDecision.primary.provider).toBe("webgpu");
    expect(gpuDecision.primary.dtype).toBe("fp16");

    const wasmDecision = routeBackgroundRemovalStrategy(portraitLike, 128, 128, {
      webGpu: false,
      deviceMemoryGb: 4,
      hardwareConcurrency: 4,
      crossOriginIsolated: false,
    });
    expect(wasmDecision.primary.modelId).toBe("modnet");
    expect(wasmDecision.primary.provider).toBe("wasm");
  });
});

describe("preprocessing & aspect-preserving unpadding", () => {
  it("letterboxes rectangular inputs without distortion and maps mask coordinates accurately", () => {
    const geom = computeLetterboxGeometry(1200, 600, 512, 32);
    expect(geom.scaledWidth).toBe(512);
    expect(geom.scaledHeight).toBe(256);
    expect(geom.padX).toBe(0);
    expect(geom.padY).toBe(128);

    const rgba = makeSolidImage(200, 100, [20, 30, 40], {
      x0: 60,
      y0: 25,
      x1: 140,
      y1: 75,
      fg: [230, 230, 230],
    });
    const { tensor, geometry } = prepareNormalizedTensorCHW(
      rgba,
      200,
      100,
      128,
      "zero-to-one",
      1
    );
    expect(tensor.length).toBe(3 * 128 * 128);

    // Paint an ideal foreground box in padded tensor coordinates & unpad back
    const syntheticMask = new Float32Array(128 * 128);
    const { padX, padY, scaledWidth, scaledHeight } = geometry;
    for (let y = padY; y < padY + scaledHeight; y++) {
      for (let x = padX; x < padX + scaledWidth; x++) {
        const origX = ((x - padX) / scaledWidth) * 200;
        const origY = ((y - padY) / scaledHeight) * 100;
        if (origX >= 60 && origX < 140 && origY >= 25 && origY < 75) {
          syntheticMask[y * 128 + x] = 1;
        }
      }
    }

    const restored = unpadAndResizeMask(syntheticMask, 128, 128, geometry, 200, 100);
    // Center foreground must be opaque; top-left background must be transparent
    expect(restored[50 * 200 + 100]).toBeGreaterThan(0.95);
    expect(restored[5 * 200 + 5]).toBeLessThan(0.05);
  });
});

describe("chroma-key backdrop detection & foreground protection", () => {
  it("protects enclosed white highlights inside a subject on a white studio backdrop", () => {
    const w = 80;
    const h = 80;
    const rgba = makeSolidImage(w, h, [250, 250, 250], {
      x0: 20,
      y0: 20,
      x1: 60,
      y1: 60,
      fg: [40, 40, 45], // dark frame around enclosed white highlight
    });
    // Add pure white interior highlight completely enclosed inside dark frame
    for (let y = 32; y < 48; y++) {
      for (let x = 32; x < 48; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 250;
        rgba[p + 1] = 250;
        rgba[p + 2] = 250;
      }
    }

    const analysis = analyseImageCharacteristics(rgba, w, h);
    expect(analysis.backdropType).toBe("white");

    const chroma = computeChromaKeyMask(rgba, w, h, analysis);
    // Outer white corner -> 0
    expect(chroma[2 * w + 2]).toBe(0);
    // Dark subject ring -> 1
    expect(chroma[24 * w + 24]).toBe(1);
    // Enclosed white highlight -> STILL protected as foreground (1)
    expect(chroma[40 * w + 40]).toBe(1);

    // Fusion keeps confident AI foreground intact while cleaning border spill
    const aiMask = new Float32Array(w * h);
    aiMask.fill(1);
    aiMask.fill(0.35, 0, w * 4);
    const fused = fuseSegmentationWithChroma(aiMask, chroma, analysis);
    expect(fused[1 * w + 10]!).toBeLessThan(0.2);
    expect(fused[40 * w + 40]).toBe(1);
  });
});

describe("matte refinement, speckle cleanup & original RGB preservation", () => {
  it("removes isolated noise specks, fills pinholes, and preserves opaque original RGB", () => {
    const w = 64;
    const h = 64;
    const mask = new Float32Array(w * h);
    // Primary foreground block 20..50
    for (let y = 20; y < 50; y++) {
      for (let x = 20; x < 50; x++) {
        mask[y * w + x] = 1;
      }
    }
    // Single 4px interior pinhole at (35,35)
    mask[35 * w + 35] = 0;
    mask[35 * w + 36] = 0;
    // Isolated 2px corner noise speck at (2,2)
    mask[2 * w + 2] = 0.9;
    mask[2 * w + 3] = 0.9;

    const { cleaned } = removeSmallForegroundIslands(mask, w, h, 0.35, 24);
    expect(cleaned[2 * w + 2]).toBe(0);
    expect(cleaned[30 * w + 30]).toBe(1);

    const filled = fillSmallInteriorHoles(cleaned, w, h, 0.5, 48);
    expect(filled[35 * w + 35]).toBeGreaterThan(0.9);

    const rgba = makeSolidImage(w, h, [230, 230, 230], {
      x0: 20,
      y0: 20,
      x1: 50,
      y1: 50,
      fg: [42, 97, 155],
    });
    const refined = refineAlphaMatte(filled, rgba, w, h, "product-crisp");
    const composited = compositeRgbaWithMask(refined.decontaminatedRgba, refined.mask, w, h);

    // Core opaque foreground pixel MUST keep bit-for-bit original RGB
    const centerP = (35 * w + 35) * 4;
    expect(composited.rgba[centerP]).toBe(42);
    expect(composited.rgba[centerP + 1]).toBe(97);
    expect(composited.rgba[centerP + 2]).toBe(155);
    expect(composited.rgba[centerP + 3]).toBeGreaterThanOrEqual(240);
  });
});

describe("quality assessor anomaly detection", () => {
  it("flags hollow-interior + halo ring failure cleanly while passing coherent mattes", () => {
    const w = 100;
    const h = 100;
    const rgba = makeSolidImage(w, h, [200, 195, 190], {
      x0: 25,
      y0: 20,
      x1: 75,
      y1: 90,
      fg: [60, 50, 45],
    });
    const analysis = analyseImageCharacteristics(rgba, w, h);

    // Coherent solid matte
    const goodMask = new Float32Array(w * h);
    for (let y = 20; y < 90; y++) {
      for (let x = 25; x < 75; x++) {
        goodMask[y * w + x] = 1;
      }
    }
    const goodMetrics = assessMatteQuality(goodMask, w, h, analysis, 1);
    expect(goodMetrics.passed).toBe(true);
    expect(goodMetrics.score).toBeGreaterThanOrEqual(85);

    // Corrupted WebGPU-style hollow interior + halo ring mask
    const hollowHaloMask = new Float32Array(w * h);
    for (let y = 20; y < 90; y++) {
      for (let x = 25; x < 75; x++) {
        const isRing = x < 30 || x >= 70 || y < 25 || y >= 85;
        if (isRing) hollowHaloMask[y * w + x] = 0.65;
      }
    }
    const badMetrics = assessMatteQuality(hollowHaloMask, w, h, analysis, 1);
    expect(badMetrics.passed).toBe(false);
    expect(badMetrics.interiorHoleRatio).toBeGreaterThan(0.5);
  });

  it("recovers true modal backdrop RGB when a cropped sprite touches one border edge", () => {
    const rgba = makeSolidImage(120, 120, [15, 118, 110], {
      x0: 0,
      y0: 30,
      x1: 42,
      y1: 90,
      fg: [255, 255, 255],
    });
    const analysis = analyseImageCharacteristics(rgba, 120, 120);
    expect(analysis.dominantBorderRgb).toEqual([15, 118, 110]);
    expect(analysis.borderInlierRatio).toBeGreaterThan(0.8);
    expect(analysis.borderInlierUniformity).toBeGreaterThan(0.95);
    expect(analysis.backdropType).toBe("solid");

    const chroma = computeChromaKeyMask(rgba, 120, 120, analysis);
    // White subject touching left border remains foreground (1), teal background becomes transparent (0)
    expect(chroma[60 * 120 + 2]).toBe(1);
    expect(chroma[60 * 120 + 20]).toBe(1);
    expect(chroma[10 * 120 + 10]).toBe(0);
    expect(chroma[60 * 120 + 100]).toBe(0);
  });

  it("clears enclosed interior background gaps across arbitrary backdrop colors without harming foreground objects", () => {
    const w = 96;
    const h = 96;
    const arbitraryBg: [number, number, number] = [238, 122, 102]; // Coral studio backdrop (not green screen)
    const objectRgb: [number, number, number] = [34, 52, 92]; // Navy foreground (e.g. character torso/arm)

    // Object spans 18..78 with an enclosed interior pocket at 38..58 (e.g. arm-torso or chair gap)
    const rgba = makeSolidImage(w, h, arbitraryBg);
    for (let y = 18; y < 78; y++) {
      for (let x = 18; x < 78; x++) {
        const inEnclosedGap = x >= 38 && x < 58 && y >= 38 && y < 58;
        const color = inEnclosedGap ? arbitraryBg : objectRgb;
        const p = (y * w + x) * 4;
        rgba[p] = color[0];
        rgba[p + 1] = color[1];
        rgba[p + 2] = color[2];
        rgba[p + 3] = 255;
      }
    }

    // Add a tiny 2x2 bright metallic pinhole at (28,28) matching object highlights -> MUST be preserved!
    for (let y = 27; y < 29; y++) {
      for (let x = 27; x < 29; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 52;
        rgba[p + 1] = 70;
        rgba[p + 2] = 110;
      }
    }

    // Simulated soft neural output: 0.28 semi-transparent haze trapped inside enclosed gap & soft pinhole at (28,28)
    const aiMask = new Float32Array(w * h);
    for (let y = 18; y < 78; y++) {
      for (let x = 18; x < 78; x++) {
        const inEnclosedGap = x >= 38 && x < 58 && y >= 38 && y < 58;
        const inPinhole = x >= 27 && x < 29 && y >= 27 && y < 29;
        if (inEnclosedGap) {
          aiMask[y * w + x] = 0.28;
        } else if (inPinhole) {
          aiMask[y * w + x] = 0.22;
        } else {
          aiMask[y * w + x] = 0.96;
        }
      }
    }

    const analysis = analyseImageCharacteristics(rgba, w, h);
    const chromaMask = computeChromaKeyMask(rgba, w, h, analysis);
    const fused = fuseSegmentationWithChroma(aiMask, chromaMask, analysis, rgba);
    const refined = refineAlphaMatte(fused, rgba, w, h, "product-crisp");
    const composited = compositeRgbaWithMask(refined.decontaminatedRgba, refined.mask, w, h);

    // 1. Enclosed background pocket center is completely transparent (`alpha = 0`) with RGB zeroed
    const pocketP = (48 * w + 48) * 4;
    expect(composited.rgba[pocketP + 3]).toBe(0);
    expect(composited.rgba[pocketP]).toBe(0);
    expect(composited.rgba[pocketP + 1]).toBe(0);
    expect(composited.rgba[pocketP + 2]).toBe(0);

    // 2. Solid foreground object torso/arm remains 100% opaque with exact original RGB untouched
    const fgP = (22 * w + 48) * 4;
    expect(composited.rgba[fgP + 3]).toBeGreaterThanOrEqual(245);
    expect(composited.rgba[fgP]).toBe(objectRgb[0]);
    expect(composited.rgba[fgP + 1]).toBe(objectRgb[1]);
    expect(composited.rgba[fgP + 2]).toBe(objectRgb[2]);

    // 3. Foreground-colored pinhole at (28,28) was safely restored instead of punching a hole in the object
    const pinP = (27 * w + 27) * 4;
    expect(composited.rgba[pinP + 3]).toBeGreaterThanOrEqual(220);
  });

  it("extracts fine text on shaded paper (keeping i-dots solid & O-counters transparent) and prevents interior body fade", () => {
    const w = 120;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const shade = Math.round((x / w) * 28);
        const p = (y * w + x) * 4;
        rgba[p] = 248 - shade;
        rgba[p + 1] = 246 - shade;
        rgba[p + 2] = 240 - shade;
        rgba[p + 3] = 255;
      }
    }
    const drawRect = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = (y * w + x) * 4;
          rgba[p] = 20;
          rgba[p + 1] = 22;
          rgba[p + 2] = 28;
        }
      }
    };
    // Hollow letter 'O' + lowercase 'i' with small dot
    drawRect(22, 24, 44, 27);
    drawRect(22, 53, 44, 56);
    drawRect(22, 24, 25, 56);
    drawRect(41, 24, 44, 56);
    drawRect(58, 24, 61, 27);
    drawRect(58, 32, 61, 56);

    const analysis = analyseImageCharacteristics(rgba, w, h);
    expect(analysis.hasFineDetailSubject).toBe(true);

    const chroma = computeChromaKeyMask(rgba, w, h, analysis);
    const refined = refineAlphaMatte(chroma, rgba, w, h, "illustration-sharp", true);
    const composited = compositeRgbaWithMask(refined.decontaminatedRgba, refined.mask, w, h);
    const quality = assessMatteQuality(refined.mask, w, h, analysis, refined.componentCount);

    expect(quality.passed).toBe(true);
    // Paper outside & inside letter 'O' -> transparent 0
    expect(composited.rgba[(4 * w + 4) * 4 + 3]).toBe(0);
    expect(composited.rgba[(40 * w + 33) * 4 + 3]).toBe(0);
    // Letter 'O' stroke & small 'i' dot -> completely opaque 255
    expect(composited.rgba[(25 * w + 33) * 4 + 3]).toBe(255);
    expect(composited.rgba[(25 * w + 59) * 4 + 3]).toBe(255);

    // Also verify solid body with 0.84 segmentation confidence locks strictly to 255 opaque (no fade)
    const bodyImg = makeSolidImage(64, 64, [240, 240, 240], {
      x0: 14,
      y0: 14,
      x1: 50,
      y1: 50,
      fg: [90, 120, 175],
    });
    const bodyMask = new Float32Array(64 * 64);
    for (let y = 14; y < 50; y++) {
      for (let x = 14; x < 50; x++) bodyMask[y * 64 + x] = 0.84;
    }
    const bodyRefined = refineAlphaMatte(bodyMask, bodyImg, 64, 64, "portrait-soft", false);
    const bodyComp = compositeRgbaWithMask(bodyRefined.decontaminatedRgba, bodyRefined.mask, 64, 64);
    expect(bodyComp.rgba[(32 * 64 + 32) * 4 + 3]).toBe(255);
  });

  it("registers Apache-2.0 ISNet & MIT BiRefNet-lite with ImageNet normalization and protects white+gray multi-tone objects from partial green-screen erasure", () => {
    const isnet = defaultModelRegistry.get("isnet");
    expect(isnet.license).toBe("Apache-2.0");
    expect(isnet.recommendedDtypeByProvider.wasm).toBe("q8");

    const birefnet = defaultModelRegistry.get("birefnet-lite");
    expect(birefnet.license).toBe("MIT");
    expect(birefnet.normalization).toBe("imagenet");

    // Edge-grazed house/product: touches bottom edge (y:68..96) & sides while upper perimeter is green screen
    const w = 96;
    const h = 96;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const whiteTopWithSpill: [number, number, number] = [232, 248, 236];
    const tealDoor: [number, number, number] = [28, 148, 145];
    const grayBase: [number, number, number] = [88, 94, 102];
    const greenScreen: [number, number, number] = [18, 210, 42];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let col = greenScreen;
        if (y >= 40 && y < 74 && x >= 12 && x < 84) {
          col = x >= 40 && x < 56 && y >= 48 ? tealDoor : whiteTopWithSpill;
        } else if (y >= 74 && x >= 2 && x < 94) {
          col = grayBase;
        }
        const p = (y * w + x) * 4;
        rgba[p] = col[0];
        rgba[p + 1] = col[1];
        rgba[p + 2] = col[2];
        rgba[p + 3] = 255;
      }
    }

    const analysis = analyseImageCharacteristics(rgba, w, h);
    expect(analysis.backdropType).toBe("green-screen");

    // Non-portrait WASM complex/fallback routing must pick Apache-2.0 ISNet rather than portrait MODNet
    const nonPortraitWasm = routeBackgroundRemovalStrategy(rgba, w, h, {
      webGpu: false,
      deviceMemoryGb: 4,
      hardwareConcurrency: 4,
      crossOriginIsolated: false,
    });
    expect(nonPortraitWasm.fallback?.modelId ?? nonPortraitWasm.primary.modelId).not.toBe("modnet");

    // Simulated saliency bias: gray base 0.94 confident, white top & teal door under-predicted at 0.22
    const biasedAiMask = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (y >= 74 && x >= 2 && x < 94) biasedAiMask[y * w + x] = 0.94;
        else if (y >= 40 && y < 74 && x >= 12 && x < 84) biasedAiMask[y * w + x] = 0.22;
      }
    }

    const chroma = computeChromaKeyMask(rgba, w, h, analysis);
    const fused = fuseSegmentationWithChroma(biasedAiMask, chroma, analysis, rgba);
    const refined = refineAlphaMatte(
      fused,
      rgba,
      w,
      h,
      "product-crisp",
      false,
      analysis.backdropType
    );
    const comp = compositeRgbaWithMask(refined.decontaminatedRgba, refined.mask, w, h);

    // Outer green screen -> 0; white top (with green bounce), teal door, and gray base ALL stay 255!
    expect(comp.rgba[(10 * w + 10) * 4 + 3]).toBe(0);
    expect(comp.rgba[(50 * w + 25) * 4 + 3]).toBe(255);
    expect(comp.rgba[(58 * w + 48) * 4 + 3]).toBe(255);
    expect(comp.rgba[(85 * w + 48) * 4 + 3]).toBe(255);

    // White top retains bright white luminance (no dark charcoal unmix smudge!)
    expect(comp.rgba[(50 * w + 25) * 4]).toBeGreaterThanOrEqual(220);
  });

  it("eliminates semi-transparent backdrop-colored borders and multi-tone surrounded trapped pockets", () => {
    const w = 96;
    const h = 96;
    const bg: [number, number, number] = [28, 198, 62];
    const lightWall: [number, number, number] = [238, 232, 214];
    const darkRoof: [number, number, number] = [68, 44, 48];
    const rgba = makeSolidImage(w, h, bg);

    // Multi-tone house ring (dark top, light bottom) enclosing a trapped green window at 38..58
    for (let y = 18; y < 78; y++) {
      for (let x = 18; x < 78; x++) {
        const inWindow = x >= 38 && x < 58 && y >= 38 && y < 58;
        const c = inWindow ? bg : y < 48 ? darkRoof : lightWall;
        const p = (y * w + x) * 4;
        rgba[p] = c[0];
        rgba[p + 1] = c[1];
        rgba[p + 2] = c[2];
        rgba[p + 3] = 255;
      }
    }

    // Blurred neural mask leaving semi-transparent outer halo (0.45 at x=16, 2px outside)
    // AND high trapped-pocket leakage (0.72 inside enclosed window!)
    const blurryAi = new Float32Array(w * h);
    for (let y = 15; y < 81; y++) {
      for (let x = 15; x < 81; x++) {
        const inObject = x >= 18 && x < 78 && y >= 18 && y < 78;
        const inWindow = x >= 38 && x < 58 && y >= 38 && y < 58;
        blurryAi[y * w + x] = inWindow ? 0.72 : inObject ? 0.95 : 0.45;
      }
    }

    const analysis = analyseImageCharacteristics(rgba, w, h);
    const chroma = computeChromaKeyMask(rgba, w, h, analysis);
    const fused = fuseSegmentationWithChroma(blurryAi, chroma, analysis, rgba, {
      refineMode: true,
      refinePass: 1,
    });
    const refined = refineAlphaMatte(
      fused,
      rgba,
      w,
      h,
      "product-crisp",
      false,
      analysis.backdropType,
      { refineMode: true, refinePass: 1 }
    );
    const comp = compositeRgbaWithMask(refined.decontaminatedRgba, refined.mask, w, h);

    // Outer 2px border halo pixel (x=16, y=48) is scrubbed cleanly to 0 (no semi-transparent green border!)
    expect(comp.rgba[(48 * w + 16) * 4 + 3]).toBe(0);
    // Trapped interior window center (x=48, y=48) is scrubbed cleanly to 0
    expect(comp.rgba[(48 * w + 48) * 4 + 3]).toBe(0);
    // Multi-tone house roof and light wall remain 100% opaque
    expect(comp.rgba[(26 * w + 48) * 4 + 3]).toBe(255);
    expect(comp.rgba[(68 * w + 48) * 4 + 3]).toBe(255);
  });

  it("refines pre-cutout transparent PNGs to strip leftover semi-transparent borders and trapped green gaps", async () => {
    const w = 80;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4); // transparent 0 exterior
    for (let y = 16; y < 64; y++) {
      for (let x = 16; x < 64; x++) {
        const isBorderHalo = x < 18 || x >= 62 || y < 18 || y >= 62;
        const isTrappedPocket = x >= 34 && x < 46 && y >= 34 && y < 46;
        const p = (y * w + x) * 4;
        if (isBorderHalo) {
          rgba[p] = 24;
          rgba[p + 1] = 205;
          rgba[p + 2] = 52;
          rgba[p + 3] = 110; // semi-transparent green border left over from prior cutout
        } else if (isTrappedPocket) {
          rgba[p] = 22;
          rgba[p + 1] = 202;
          rgba[p + 2] = 48;
          rgba[p + 3] = 240; // trapped green interior gap
        } else {
          rgba[p] = 45;
          rgba[p + 1] = 65;
          rgba[p + 2] = 135;
          rgba[p + 3] = 255;
        }
      }
    }

    const pre = analyzePreCutoutAlpha(rgba, w, h);
    expect(pre.hasPreExistingCutout).toBe(true);
    expect(pre.inferredBackdropType).toBe("green-screen");

    const seed = buildRefinedMaskFromExistingCutout(rgba, w, h, pre, 1);
    expect(seed[17 * w + 40]).toBe(0);

    const output = await executeBackgroundRemovalPipeline({
      rgba,
      width: w,
      height: h,
      refineMode: true,
      refinePass: 1,
      device: {
        webGpu: false,
        deviceMemoryGb: 4,
        hardwareConcurrency: 4,
        crossOriginIsolated: false,
      },
    });

    // Semi-transparent border halo & trapped green gap -> 0; solid navy body -> 255
    expect(output.alphaUint8[17 * w + 40]).toBe(0);
    expect(output.alphaUint8[40 * w + 40]).toBe(0);
    expect(output.alphaUint8[24 * w + 24]).toBe(255);
  });

  it("removes brushed areas and auto-scans other matching trapped pockets & border fringes from edited output", () => {
    const w = 96;
    const h = 96;
    const rgba = new Uint8ClampedArray(w * h * 4); // transparent exterior
    const pocketGreen: [number, number, number] = [24, 206, 52];

    for (let y = 14; y < 82; y++) {
      for (let x = 14; x < 82; x++) {
        const isHaloBorder = x < 16 || x >= 80 || y < 16 || y >= 80;
        const inPocketA = x >= 26 && x < 38 && y >= 40 && y < 52;
        const inPocketB = x >= 58 && x < 70 && y >= 40 && y < 52;
        const p = (y * w + x) * 4;
        if (isHaloBorder) {
          rgba[p] = pocketGreen[0];
          rgba[p + 1] = pocketGreen[1];
          rgba[p + 2] = pocketGreen[2];
          rgba[p + 3] = 115; // leftover semi-transparent green border
        } else if (inPocketA || inPocketB) {
          rgba[p] = pocketGreen[0];
          rgba[p + 1] = pocketGreen[1];
          rgba[p + 2] = pocketGreen[2];
          rgba[p + 3] = 248; // two trapped pockets inside sprite
        } else {
          rgba[p] = y < 46 ? 240 : 60;
          rgba[p + 1] = y < 46 ? 242 : 70;
          rgba[p + 2] = y < 46 ? 245 : 85;
          rgba[p + 3] = 255;
        }
      }
    }

    // User brushes ONLY over pocket A (26..38), leaving pocket B & border halo unbrushed
    const brushRemoveMask = new Uint8Array(w * h);
    for (let y = 40; y < 52; y++) {
      for (let x = 26; x < 38; x++) {
        brushRemoveMask[y * w + x] = 255;
      }
    }

    const result = refineCutoutWithBrushAndAutoScan(rgba, w, h, {
      brushRemoveMask,
      passLevel: 1,
    });

    // Brushed pocket A -> removed; unbrushed matching pocket B -> auto-removed; border halo -> removed; object intact!
    expect(result.brushedRemovedPixels).toBeGreaterThan(100);
    expect(result.alphaUint8[46 * w + 32]).toBe(0);
    expect(result.alphaUint8[46 * w + 64]).toBe(0);
    expect(result.alphaUint8[15 * w + 48]).toBe(0);
    expect(result.alphaUint8[24 * w + 48]).toBe(255);
    expect(result.alphaUint8[68 * w + 48]).toBe(255);
  });

  it("protects pastel mint-green body panels on pure green screen even when neural saliency dips", () => {
    const w = 96;
    const h = 96;
    const rgba = makeSolidImage(w, h, [20, 215, 35]);

    // Cream roof (y 24..43), pastel mint lower panel (y 44..67), dark wheel tires (y 62..71)
    for (let y = 24; y < 44; y++) {
      for (let x = 22; x < 74; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 240;
        rgba[p + 1] = 232;
        rgba[p + 2] = 165;
      }
    }
    for (let y = 44; y < 68; y++) {
      for (let x = 22; x < 74; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 115;
        rgba[p + 1] = 200;
        rgba[p + 2] = 150;
      }
    }
    for (let y = 62; y < 72; y++) {
      for (let x = 28; x < 40; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 45;
        rgba[p + 1] = 48;
        rgba[p + 2] = 52;
      }
    }

    expect(
      isConfirmedBackdropColor(115, 200, 150, 20, 215, 35, "green-screen", 74)
    ).toBe(false);
    expect(
      isConfirmedBackdropColor(24, 212, 38, 20, 215, 35, "green-screen", 74)
    ).toBe(true);

    const analysis = analyseImageCharacteristics(rgba, w, h);
    const ck = computeChromaKeyMask(rgba, w, h, analysis);
    const aiMask = new Float32Array(w * h);
    for (let y = 24; y < 72; y++) {
      for (let x = 22; x < 74; x++) {
        // Simulate AI saliency dropping on the right mint-green side of the van body
        aiMask[y * w + x] = y >= 44 && x >= 48 ? 0.42 : 0.94;
      }
    }

    const fused = fuseSegmentationWithChroma(aiMask, ck, analysis);

    // Outer green screen cleared, while roof, wheel, and low-AI mint body panel stay opaque
    expect(fused[5 * w + 5]).toBeLessThan(0.05);
    expect(fused[34 * w + 48]).toBeGreaterThanOrEqual(0.93);
    expect(fused[66 * w + 34]).toBeGreaterThanOrEqual(0.93);
    expect(fused[55 * w + 62]).toBeGreaterThanOrEqual(0.95);
  });

  it("smartRestoreFromOriginalWithBrush dynamically recovers erased object parts and missed tiny details while rejecting grazed green screen", () => {
    const w = 96;
    const h = 96;
    const originalRgba = makeSolidImage(w, h, [20, 215, 35]);

    // Mint camper van body (x 20..76, y 28..72) + cream stripe + thin antenna/trim pixels
    for (let y = 28; y <= 72; y++) {
      for (let x = 20; x <= 76; x++) {
        const p = (y * w + x) * 4;
        originalRgba[p] = y < 44 ? 236 : 112;
        originalRgba[p + 1] = y < 44 ? 228 : 196;
        originalRgba[p + 2] = y < 44 ? 168 : 148;
      }
    }

    // Current cutout has half of the mint body erroneously erased (x 20..52, y 44..72)
    // plus an untouched eroded seam nearby (x 53..55, y 56..58)
    const currentRgba = new Uint8ClampedArray(originalRgba);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const isVan = x >= 20 && x <= 76 && y >= 28 && y <= 72;
        const erroneouslyErased =
          (x >= 20 && x <= 52 && y >= 44 && y <= 72) ||
          (x >= 53 && x <= 55 && y >= 56 && y <= 58);
        if (!isVan || erroneouslyErased) {
          currentRgba[p] = 0;
          currentRgba[p + 1] = 0;
          currentRgba[p + 2] = 0;
          currentRgba[p + 3] = 0;
        }
      }
    }

    // User paints Smart Restore loosely across part of the erased mint panel AND grazes outer green (x 10..42, y 50..64)
    const restoreBrushMask = new Uint8Array(w * h);
    for (let y = 50; y <= 64; y++) {
      for (let x = 10; x <= 42; x++) {
        restoreBrushMask[y * w + x] = 255;
      }
    }

    const restored = smartRestoreFromOriginalWithBrush(currentRgba, w, h, {
      originalRgba,
      restoreBrushMask,
      backdropHint: {
        backdropType: "green-screen",
        dominantBorderRgb: [20, 215, 35],
      },
    });

    // Directly brushed erased body recovers cleanly
    expect(restored.alphaUint8[56 * w + 32]).toBeGreaterThanOrEqual(245);
    // Adjacent connected missed mint details outside brush box expand dynamically
    expect(restored.smartExpandedPixels).toBeGreaterThan(200);
    expect(restored.alphaUint8[68 * w + 46]).toBeGreaterThanOrEqual(245);
    expect(restored.alphaUint8[57 * w + 54]).toBeGreaterThanOrEqual(245);
    // Accidentally grazed outer green screen remains transparent
    expect(restored.alphaUint8[56 * w + 12]).toBe(0);
    expect(restored.alphaUint8[56 * w + 18]).toBe(0);
  });

  it("peels bright headlight green flare and dark tire-shadow green without promoting halos to foreground", () => {
    const w = 96;
    const h = 96;
    const rgba = makeSolidImage(w, h, [20, 215, 35]);

    // Mint camper body (x 22..72, y 26..70) + headlight flare halo (x 73..80, y 42..56)
    // + under-tire shadow green (x 26..68, y 71..76)
    for (let y = 26; y <= 70; y++) {
      for (let x = 22; x <= 72; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = y < 44 ? 240 : 115;
        rgba[p + 1] = y < 44 ? 232 : 200;
        rgba[p + 2] = y < 44 ? 165 : 150;
      }
    }
    for (let y = 42; y <= 56; y++) {
      for (let x = 73; x <= 80; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 92;
        rgba[p + 1] = 250;
        rgba[p + 2] = 44;
      }
    }
    for (let y = 71; y <= 76; y++) {
      for (let x = 26; x <= 68; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 10;
        rgba[p + 1] = 132;
        rgba[p + 2] = 24;
      }
    }

    expect(isConfirmedBackdropColor(92, 250, 44, 20, 215, 35, "green-screen", 68)).toBe(true);
    expect(isConfirmedBackdropColor(10, 132, 24, 20, 215, 35, "green-screen", 68)).toBe(true);
    expect(isConfirmedBackdropColor(115, 200, 150, 20, 215, 35, "green-screen", 68)).toBe(false);

    const analysis = analyseImageCharacteristics(rgba, w, h);
    const ck = computeChromaKeyMask(rgba, w, h, analysis);
    const aiMask = new Float32Array(w * h);
    for (let y = 26; y <= 70; y++) {
      for (let x = 22; x <= 72; x++) {
        aiMask[y * w + x] = 0.94;
      }
    }
    // Simulate leaky AI prediction spilling onto headlight flare and under-car shadow
    for (let y = 42; y <= 56; y++) {
      for (let x = 73; x <= 80; x++) {
        aiMask[y * w + x] = 0.85;
      }
    }
    for (let y = 71; y <= 76; y++) {
      for (let x = 26; x <= 68; x++) {
        aiMask[y * w + x] = 0.82;
      }
    }

    const fused = fuseSegmentationWithChroma(aiMask, ck, analysis, rgba);
    const peeled = peelExteriorScreenHalo(fused, rgba, w, h, [[20, 215, 35]], "green-screen");

    // Headlight green flare & under-car shadow peeled completely while mint body stays intact
    expect(peeled[49 * w + 76]).toBe(0);
    expect(peeled[73 * w + 48]).toBe(0);
    expect(peeled[55 * w + 48]).toBeGreaterThanOrEqual(0.93);
    expect(peeled[34 * w + 48]).toBeGreaterThanOrEqual(0.93);
  });

  it("analyzing background brush removes overlapped green halo while protecting connected object surfaces", () => {
    const w = 96;
    const h = 96;
    const rgba = makeSolidImage(w, h, [0, 0, 0]);
    for (let i = 3; i < rgba.length; i += 4) rgba[i] = 0;

    // Mint camper object on x 24..64, y 24..72 + stubborn unremoved green halo ring on x 65..74, y 34..62
    for (let y = 24; y <= 72; y++) {
      for (let x = 24; x <= 64; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 115;
        rgba[p + 1] = 200;
        rgba[p + 2] = 150;
        rgba[p + 3] = 255;
      }
    }
    for (let y = 34; y <= 62; y++) {
      for (let x = 65; x <= 74; x++) {
        const p = (y * w + x) * 4;
        rgba[p] = 88;
        rgba[p + 1] = 246;
        rgba[p + 2] = 42;
        rgba[p + 3] = 255;
      }
    }

    // User loosely brushes across BOTH the green halo (x 65..74) AND overlaps onto the mint body (x 56..64)
    const brushMask = new Uint8Array(w * h);
    for (let y = 40; y <= 56; y++) {
      for (let x = 56; x <= 74; x++) {
        brushMask[y * w + x] = 255;
      }
    }

    const result = refineCutoutWithBrushAndAutoScan(rgba, w, h, {
      brushRemoveMask: brushMask,
      analyzeBeforeRemove: true,
      backdropHint: {
        backdropType: "green-screen",
        dominantBorderRgb: [20, 215, 35],
      },
    });

    // Green halo removed cleanly; overlapped connected mint body was protected!
    expect(result.alphaUint8[48 * w + 69]).toBe(0);
    expect(result.alphaUint8[48 * w + 60]).toBe(255);
    expect(result.protectedObjectPixels).toBeGreaterThan(100);
    expect(result.brushedRemovedPixels).toBeGreaterThan(100);
  });
});
