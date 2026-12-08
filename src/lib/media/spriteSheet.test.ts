import { describe, expect, it } from "vitest";
import {
  calculateAutoSpriteFrameEstimate,
  DEFAULT_AUTO_SPRITE_CONFIG,
  formatUniformSpriteFrameName,
} from "@/features/sprite-sheet/services/autoSpritePipeline";
import {
  computeSpriteSheetLayout,
  DEFAULT_SPRITE_SHEET_CONFIG,
  deriveAnimationRangesFromFrames,
  detectOpaqueBounds,
  extractFilenameSerial,
  generateSpriteAtlasJson,
  generateSpriteCss,
  inferAnimationGroupName,
  sortItemsByBatchAndSerial,
  sortItemsByFilenameSerial,
} from "./spriteSheet";

describe("Sprite Sheet Geometry & Packing", () => {
  it("computes Auto Grid balanced dimensions for uneven sprite counts", () => {
    expect(DEFAULT_SPRITE_SHEET_CONFIG.outputFormat).toBe("webp");
    const frames = Array.from({ length: 5 }, (_, i) => ({
      id: `f${i}`,
      name: `hero-${i}.png`,
      width: 32,
      height: 48,
    }));

    const layout = computeSpriteSheetLayout(frames, DEFAULT_SPRITE_SHEET_CONFIG);
    expect(layout.columns).toBe(3);
    expect(layout.rows).toBe(2);
    expect(layout.cellWidth).toBe(32);
    expect(layout.cellHeight).toBe(48);
    expect(layout.sheetWidth).toBe(96);
    expect(layout.sheetHeight).toBe(96);
    expect(layout.placements).toHaveLength(5);
  });

  it("applies custom columns/rows, fixed tile dimensions, spacing, padding, and alignment", () => {
    const frames = [
      { id: "a", name: "a.png", width: 20, height: 10 },
      { id: "b", name: "b.png", width: 40, height: 20 },
      { id: "c", name: "c.png", width: 32, height: 32 },
      { id: "d", name: "d.png", width: 32, height: 32 },
    ];

    const layout = computeSpriteSheetLayout(frames, {
      ...DEFAULT_SPRITE_SHEET_CONFIG,
      layoutMode: "fixed-grid",
      columns: 3,
      rows: 2,
      cellWidthPx: 64,
      cellHeightPx: 64,
      spacingPx: 4,
      paddingPx: 8,
      alignment: "bottom-right",
      fitMode: "center",
    });

    // width = 8*2 + 3*64 + 2*4 = 16 + 192 + 8 = 216
    // height = 8*2 + 2*64 + 1*4 = 16 + 128 + 4 = 148
    expect(layout.sheetWidth).toBe(216);
    expect(layout.sheetHeight).toBe(148);

    const p0 = layout.placements[0]!;
    expect(p0.cellX).toBe(8);
    expect(p0.cellY).toBe(8);
    // bottom-right unscaled 20x10 inside 64x64 cell at (8,8) -> drawX = 8 + 44 = 52, drawY = 8 + 54 = 62
    expect(p0.drawX).toBe(52);
    expect(p0.drawY).toBe(62);
  });

  it("supports exact-sheet-size mode carving exact cells inside fixed total pixel dimensions", () => {
    const frames = Array.from({ length: 8 }, (_, i) => ({
      id: `s${i}`,
      name: `s${i}.png`,
      width: 120,
      height: 120,
    }));

    const layout = computeSpriteSheetLayout(frames, {
      ...DEFAULT_SPRITE_SHEET_CONFIG,
      layoutMode: "exact-sheet-size",
      columns: 4,
      rows: 2,
      sheetWidthPx: 400,
      sheetHeightPx: 200,
      spacingPx: 0,
      paddingPx: 0,
    });

    expect(layout.sheetWidth).toBe(400);
    expect(layout.sheetHeight).toBe(200);
    expect(layout.cellWidth).toBe(100);
    expect(layout.cellHeight).toBe(100);
    expect(layout.placements[7]!.cellX).toBe(300);
    expect(layout.placements[7]!.cellY).toBe(100);
  });

  it("detects tightest non-transparent sprite bounds", () => {
    const data = new Uint8ClampedArray(10 * 10 * 4);
    const setOpaque = (x: number, y: number) => {
      const idx = (y * 10 + x) * 4;
      data[idx] = 255;
      data[idx + 3] = 255;
    };
    setOpaque(2, 3);
    setOpaque(7, 8);
    const bounds = detectOpaqueBounds({
      width: 10,
      height: 10,
      data,
      colorSpace: "srgb",
    } as ImageData);
    expect(bounds).toEqual({ x: 2, y: 3, width: 6, height: 6 });
  });

  it("generates parseable JSON atlas and CSS spritesheet map", () => {
    const layout = computeSpriteSheetLayout(
      [
        { id: "1", name: "walk 01.png", width: 32, height: 32 },
        { id: "2", name: "walk 02.png", width: 32, height: 32 },
      ],
      DEFAULT_SPRITE_SHEET_CONFIG
    );

    const parsed = JSON.parse(generateSpriteAtlasJson(layout, "hero.png"));
    expect(parsed.meta.image).toBe("hero.png");
    expect(parsed.meta.size).toEqual({ w: 64, h: 32 });
    expect(Object.keys(parsed.frames)).toEqual(["000_walk 01.png", "001_walk 02.png"]);

    const css = generateSpriteCss(layout, "hero.png");
    expect(css).toContain('background-image: url("hero.png")');
    expect(css).toContain(".sprite-1-walk-02");
    expect(css).toContain("background-position: -32px -0px;");
  });
});

describe("Filename Serial Detection & Auto-Ordering", () => {
  it("arranges files with mixed text serially (03, 30, 042, 50, 0102)", () => {
    const uploaded = [
      { name: "walk 0102.png" },
      { name: "jump 03.png" },
      { name: "dash 50.png" },
      { name: "attack 042.png" },
      { name: "idle 30.png" },
    ];

    const result = sortItemsByFilenameSerial(uploaded, (f) => f.name);
    expect(result.sortedBySerial).toBe(true);
    expect(result.serialCount).toBe(5);
    expect(result.items.map((x) => x.name)).toEqual([
      "jump 03.png",
      "idle 30.png",
      "attack 042.png",
      "dash 50.png",
      "walk 0102.png",
    ]);
  });

  it("ignores dimension and version markers when extracting serial indices", () => {
    expect(extractFilenameSerial("hero_02_64x64_v3.png").primarySerial).toBe(2);
    expect(extractFilenameSerial("hero_10_64x64_v1.png").primarySerial).toBe(10);

    const arranged = sortItemsByFilenameSerial(
      [
        { name: "hero_10_64x64_v1.png" },
        { name: "hero_02_64x64_v3.png" },
      ],
      (f) => f.name
    );
    expect(arranged.items.map((x) => x.name)).toEqual([
      "hero_02_64x64_v3.png",
      "hero_10_64x64_v1.png",
    ]);
  });

  it("preserves exact import order when no filenames contain serial numbers", () => {
    const unnumbered = [
      { name: "zebra.png" },
      { name: "apple.png" },
      { name: "mango.png" },
    ];
    const result = sortItemsByFilenameSerial(unnumbered, (f) => f.name);
    expect(result.sortedBySerial).toBe(false);
    expect(result.serialCount).toBe(0);
    expect(result.items.map((x) => x.name)).toEqual([
      "zebra.png",
      "apple.png",
      "mango.png",
    ]);
  });

  it("places serial-numbered sprites first in ascending order and keeps unnumbered sprites in import order", () => {
    const mixed = [
      { name: "extra-shadow.png" },
      { name: "run_10.png" },
      { name: "extra-glow.png" },
      { name: "run_2.png" },
    ];
    const result = sortItemsByFilenameSerial(mixed, (f) => f.name);
    expect(result.items.map((x) => x.name)).toEqual([
      "run_2.png",
      "run_10.png",
      "extra-shadow.png",
      "extra-glow.png",
    ]);
  });

  it("defaults Auto Sprite Sheet crop to square (1:1) with uniform serial filenames", () => {
    expect(DEFAULT_AUTO_SPRITE_CONFIG.transform.preset).toBe("square");
    expect(DEFAULT_AUTO_SPRITE_CONFIG.removeBackground).toBe(true);

    const f1 = formatUniformSpriteFrameName("walk cycle", 1, 0);
    const f12 = formatUniformSpriteFrameName("walk cycle", 12, 2.75);
    expect(f1).toBe("walk_cycle_0001_0-00s.png");
    expect(f12).toBe("walk_cycle_0012_2-75s.png");

    const arranged = sortItemsByFilenameSerial(
      [{ name: f12 }, { name: f1 }],
      (x) => x.name
    );
    expect(arranged.sortedBySerial).toBe(true);
    expect(arranged.items.map((x) => x.name)).toEqual([f1, f12]);
  });

  it("keeps multi-batch character animations separated by clip (walk 1..24 then idle 1..40), aligns rows, and exports JSON animation ranges", () => {
    expect(inferAnimationGroupName("walk_0012.png")).toBe("walk");
    expect(inferAnimationGroupName("hero-idle-040.png")).toBe("hero-idle");

    // Deliberately shuffled batch B frames before/between batch A frames with explicit batch names
    const batchA = Array.from({ length: 24 }, (_, idx) => {
      const n = 24 - idx;
      return {
        id: `a-${n}`,
        name: `attack_${String(n).padStart(2, "0")}.png`,
        groupName: "attack",
        width: 32,
        height: 32,
      };
    });
    const batchB = Array.from({ length: 40 }, (_, idx) => {
      const n = 40 - idx;
      return {
        id: `b-${n}`,
        name: `idle_${String(n).padStart(2, "0")}.png`,
        groupName: "idle",
        width: 32,
        height: 32,
      };
    });

    const sorted = sortItemsByBatchAndSerial(
      [...batchA, ...batchB],
      (f) => f.name,
      (f) => f.groupName
    );
    expect(sorted.groupCount).toBe(2);
    expect(sorted.items[0]!.name).toBe("attack_01.png");
    expect(sorted.items[23]!.name).toBe("attack_24.png");
    expect(sorted.items[24]!.name).toBe("idle_01.png");
    expect(sorted.items[63]!.name).toBe("idle_40.png");

    // Columns=8 -> attack (24) takes 3 full rows (0..2), idle (40) starts row 3 and takes 5 full rows (3..7)
    const layout = computeSpriteSheetLayout(sorted.items, {
      ...DEFAULT_SPRITE_SHEET_CONFIG,
      layoutMode: "fixed-grid",
      columns: 8,
      rows: 8,
      alignAnimationsToNewRows: true,
    });
    expect(layout.rows).toBe(8);
    expect(layout.placements[24]!.col).toBe(0);
    expect(layout.placements[24]!.row).toBe(3);

    const ranges = deriveAnimationRangesFromFrames(sorted.items, 12);
    expect(ranges).toHaveLength(2);
    expect(ranges[0]).toMatchObject({ name: "attack", startFrame: 0, endFrame: 23 });
    expect(ranges[1]).toMatchObject({ name: "idle", startFrame: 24, endFrame: 63 });

    const atlas = JSON.parse(generateSpriteAtlasJson(layout, "hero.png", ranges));
    expect(atlas.animations.attack).toMatchObject({
      startFrame: 0,
      endFrame: 23,
      firstFrame: 1,
      lastFrame: 24,
      frameCount: 24,
      rowStart: 0,
      rowEnd: 2,
      fps: 12,
    });
    expect(atlas.animations.idle).toMatchObject({
      startFrame: 24,
      endFrame: 63,
      firstFrame: 25,
      lastFrame: 64,
      frameCount: 40,
      rowStart: 3,
      rowEnd: 7,
      fps: 12,
    });
  });

  it("ignores extractor timestamp suffixes across 1.00s+ boundaries and divides clips with numeric prefixes cleanly by ending frame number", () => {
    const extracted = [
      "sprite_frame_0005_1-00s.png",
      "sprite_frame_0002_0-25s.png",
      "sprite_frame_0009_2-00s.png",
      "sprite_frame_0001_0-00s.png",
      "sprite_frame_0010_2-25s.png",
      "sprite_frame_0003_0-50s.png",
      "sprite_frame_0006_1-25s.png",
    ].map((name) => ({ name }));

    const arrangedExtracted = sortItemsByBatchAndSerial(
      extracted,
      (f) => f.name,
      () => undefined
    );
    expect(arrangedExtracted.items.map((x) => x.name)).toEqual([
      "sprite_frame_0001_0-00s.png",
      "sprite_frame_0002_0-25s.png",
      "sprite_frame_0003_0-50s.png",
      "sprite_frame_0005_1-00s.png",
      "sprite_frame_0006_1-25s.png",
      "sprite_frame_0009_2-00s.png",
      "sprite_frame_0010_2-25s.png",
    ]);

    const clip1 = Array.from({ length: 20 }, (_, i) => ({
      name: `clip1_${20 - i}.png`,
    }));
    const clip2 = Array.from({ length: 20 }, (_, i) => ({
      name: `clip2_${20 - i}.png`,
    }));
    const arrangedClips = sortItemsByBatchAndSerial(
      [...clip1, ...clip2],
      (f) => f.name,
      () => undefined
    );
    expect(arrangedClips.groupCount).toBe(2);
    expect(arrangedClips.items[0]!.name).toBe("clip1_1.png");
    expect(arrangedClips.items[19]!.name).toBe("clip1_20.png");
    expect(arrangedClips.items[20]!.name).toBe("clip2_1.png");
    expect(arrangedClips.items[39]!.name).toBe("clip2_20.png");
  });

  it("calculates selected seconds, frame count, and auto-synced max frames cleanly", () => {
    const estimate = calculateAutoSpriteFrameEstimate(5.71, {
      framesPerSecond: 8,
      startSec: 0,
      endSec: 5.71,
      maxFramesLimit: 120,
    });
    expect(estimate.selectedSeconds).toBe(5.71);
    expect(estimate.calculatedFrames).toBe(46);
    expect(estimate.effectiveMaxFrames).toBe(46);
    expect(estimate.isAtSafeCeiling).toBe(false);

    const portionEstimate = calculateAutoSpriteFrameEstimate(5.71, {
      framesPerSecond: 2,
      startSec: 1.0,
      endSec: 1.5,
      maxFramesLimit: 46,
    });
    expect(portionEstimate.selectedSeconds).toBe(0.5);
    expect(portionEstimate.calculatedFrames).toBe(2);
    expect(portionEstimate.effectiveMaxFrames).toBe(2);

    const safeCeiling = calculateAutoSpriteFrameEstimate(60, {
      framesPerSecond: 10,
      startSec: 0,
      endSec: 60,
      maxFramesLimit: 24,
    });
    expect(safeCeiling.calculatedFrames).toBe(300);
    expect(safeCeiling.effectiveMaxFrames).toBe(300);
    expect(safeCeiling.isAtSafeCeiling).toBe(true);
  });
});
