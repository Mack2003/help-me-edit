import {
  encodeImageDataToFormat,
  extensionForImageFormat,
  type EncodableImageFormat,
  type EncodedImageOutput,
} from "@/lib/media/imageEncoder";
import type { PipelineStep } from "@/lib/pipeline/pipelineComposer";

export type SpriteLayoutMode = "auto-grid" | "fixed-grid" | "exact-sheet-size";

export type SpriteAlignment =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "center"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type SpriteCellFitMode = "contain" | "cover" | "center" | "stretch";

export type SpriteBackdropPreset =
  | "checkerboard"
  | "transparent"
  | "#ffffff"
  | "#000000"
  | "#374151"
  | "custom";

export interface SpriteSheetConfig {
  layoutMode: SpriteLayoutMode;
  columns: number;
  rows: number;
  sheetWidthPx: number;
  sheetHeightPx: number;
  cellWidthPx: number | null; // null = auto max frame width
  cellHeightPx: number | null; // null = auto max frame height
  spacingPx: number;
  paddingPx: number;
  alignment: SpriteAlignment;
  fitMode: SpriteCellFitMode;
  trimTransparent: boolean;
  pixelated: boolean;
  backgroundHex: string; // "transparent" or hex string
  outputFormat: EncodableImageFormat;
  quality: number;
  lossless: boolean;
}

export const DEFAULT_SPRITE_SHEET_CONFIG: SpriteSheetConfig = {
  layoutMode: "auto-grid",
  columns: 4,
  rows: 2,
  sheetWidthPx: 1024,
  sheetHeightPx: 1024,
  cellWidthPx: null,
  cellHeightPx: null,
  spacingPx: 0,
  paddingPx: 0,
  alignment: "center",
  fitMode: "contain",
  trimTransparent: false,
  pixelated: false,
  backgroundHex: "transparent",
  outputFormat: "png",
  quality: 92,
  lossless: true,
};

export interface SpriteBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpriteFrameInputMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  trimBounds?: SpriteBounds;
}

export interface SpriteCellPlacement {
  frameId: string;
  name: string;
  index: number;
  col: number;
  row: number;
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
  srcX: number;
  srcY: number;
  srcWidth: number;
  srcHeight: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
  sourceWidth: number;
  sourceHeight: number;
}

export interface ComputedSpriteSheetLayout {
  sheetWidth: number;
  sheetHeight: number;
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  spacingPx: number;
  paddingPx: number;
  placements: SpriteCellPlacement[];
}

/**
 * Scans RGBA pixel data to locate the tightest non-transparent bounding box.
 */
export function detectOpaqueBounds(imageData: ImageData, alphaThreshold = 4): SpriteBounds {
  const { width, height, data } = imageData;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      if ((data[rowOffset + x * 4 + 3] ?? 0) >= alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, width, height };
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX + 1),
    height: Math.max(1, maxY - minY + 1),
  };
}

function getAlignmentFactors(alignment: SpriteAlignment): { fx: number; fy: number } {
  const fx = alignment.includes("left")
    ? 0
    : alignment.includes("right")
    ? 1
    : 0.5;
  const fy = alignment.startsWith("top")
    ? 0
    : alignment.startsWith("bottom")
    ? 1
    : 0.5;
  return { fx, fy };
}

/**
 * Computes deterministic sprite sheet grid geometry, tile sizes, spacing/padding,
 * and per-sprite draw coordinates across auto-grid, fixed-grid, and exact pixel sheet modes.
 */
export function computeSpriteSheetLayout(
  frames: SpriteFrameInputMeta[],
  config: SpriteSheetConfig
): ComputedSpriteSheetLayout {
  const spacing = Math.max(0, Math.min(256, Math.round(config.spacingPx || 0)));
  const padding = Math.max(0, Math.min(256, Math.round(config.paddingPx || 0)));

  if (frames.length === 0) {
    const cols = Math.max(1, Math.round(config.columns || 1));
    const rows = Math.max(1, Math.round(config.rows || 1));
    const cw = Math.max(16, Math.round(config.cellWidthPx ?? 64));
    const ch = Math.max(16, Math.round(config.cellHeightPx ?? 64));
    return {
      sheetWidth:
        config.layoutMode === "exact-sheet-size"
          ? Math.max(32, Math.round(config.sheetWidthPx || 512))
          : padding * 2 + cols * cw + (cols - 1) * spacing,
      sheetHeight:
        config.layoutMode === "exact-sheet-size"
          ? Math.max(32, Math.round(config.sheetHeightPx || 512))
          : padding * 2 + rows * ch + (rows - 1) * spacing,
      columns: cols,
      rows,
      cellWidth: cw,
      cellHeight: ch,
      spacingPx: spacing,
      paddingPx: padding,
      placements: [],
    };
  }

  let columns = 1;
  let rows = 1;
  if (config.layoutMode === "auto-grid") {
    columns = Math.max(1, Math.ceil(Math.sqrt(frames.length)));
    rows = Math.max(1, Math.ceil(frames.length / columns));
  } else {
    columns = Math.max(1, Math.min(256, Math.round(config.columns || 1)));
    const minRows = Math.ceil(frames.length / columns);
    rows =
      config.layoutMode === "fixed-grid"
        ? Math.max(minRows, Math.round(config.rows || minRows))
        : Math.max(1, Math.round(config.rows || minRows));
  }

  const effectiveBoxes = frames.map((f) =>
    config.trimTransparent && f.trimBounds
      ? f.trimBounds
      : { x: 0, y: 0, width: f.width, height: f.height }
  );
  const autoCellW = Math.max(1, ...effectiveBoxes.map((b) => b.width));
  const autoCellH = Math.max(1, ...effectiveBoxes.map((b) => b.height));

  let cellWidth: number;
  let cellHeight: number;
  let sheetWidth: number;
  let sheetHeight: number;

  if (config.layoutMode === "exact-sheet-size") {
    sheetWidth = Math.max(32, Math.min(16384, Math.round(config.sheetWidthPx || 1024)));
    sheetHeight = Math.max(32, Math.min(16384, Math.round(config.sheetHeightPx || 1024)));
    const availW = Math.max(columns, sheetWidth - padding * 2 - (columns - 1) * spacing);
    const availH = Math.max(rows, sheetHeight - padding * 2 - (rows - 1) * spacing);
    cellWidth = Math.max(1, Math.floor(availW / columns));
    cellHeight = Math.max(1, Math.floor(availH / rows));
  } else {
    cellWidth = Math.max(1, Math.round(config.cellWidthPx ?? autoCellW));
    cellHeight = Math.max(1, Math.round(config.cellHeightPx ?? autoCellH));
    sheetWidth = padding * 2 + columns * cellWidth + Math.max(0, columns - 1) * spacing;
    sheetHeight = padding * 2 + rows * cellHeight + Math.max(0, rows - 1) * spacing;
  }

  const { fx, fy } = getAlignmentFactors(config.alignment);
  const maxSlots = config.layoutMode === "exact-sheet-size" ? columns * rows : frames.length;
  const count = Math.min(frames.length, maxSlots);

  const placements: SpriteCellPlacement[] = [];

  for (let i = 0; i < count; i += 1) {
    const f = frames[i]!;
    const box = effectiveBoxes[i]!;
    const col = i % columns;
    const row = Math.floor(i / columns);
    const cellX = padding + col * (cellWidth + spacing);
    const cellY = padding + row * (cellHeight + spacing);

    let srcX = box.x;
    let srcY = box.y;
    let srcWidth = Math.max(1, box.width);
    let srcHeight = Math.max(1, box.height);
    let drawW = cellWidth;
    let drawH = cellHeight;

    if (config.fitMode === "stretch") {
      drawW = cellWidth;
      drawH = cellHeight;
    } else if (config.fitMode === "center") {
      drawW = Math.min(srcWidth, cellWidth);
      drawH = Math.min(srcHeight, cellHeight);
      if (srcWidth > cellWidth) {
        srcX += Math.floor((srcWidth - cellWidth) * fx);
        srcWidth = cellWidth;
      }
      if (srcHeight > cellHeight) {
        srcY += Math.floor((srcHeight - cellHeight) * fy);
        srcHeight = cellHeight;
      }
    } else if (config.fitMode === "contain") {
      const scale = Math.min(cellWidth / srcWidth, cellHeight / srcHeight);
      drawW = Math.max(1, Math.round(srcWidth * scale));
      drawH = Math.max(1, Math.round(srcHeight * scale));
    } else if (config.fitMode === "cover") {
      const targetRatio = cellWidth / cellHeight;
      const srcRatio = srcWidth / srcHeight;
      if (srcRatio > targetRatio) {
        const croppedW = Math.max(1, Math.round(srcHeight * targetRatio));
        srcX += Math.round((srcWidth - croppedW) * fx);
        srcWidth = croppedW;
      } else if (srcRatio < targetRatio) {
        const croppedH = Math.max(1, Math.round(srcWidth / targetRatio));
        srcY += Math.round((srcHeight - croppedH) * fy);
        srcHeight = croppedH;
      }
      drawW = cellWidth;
      drawH = cellHeight;
    }

    const drawX = cellX + Math.round((cellWidth - drawW) * fx);
    const drawY = cellY + Math.round((cellHeight - drawH) * fy);

    placements.push({
      frameId: f.id,
      name: f.name,
      index: i,
      col,
      row,
      cellX,
      cellY,
      cellWidth,
      cellHeight,
      srcX,
      srcY,
      srcWidth,
      srcHeight,
      drawX,
      drawY,
      drawWidth: drawW,
      drawHeight: drawH,
      sourceWidth: f.width,
      sourceHeight: f.height,
    });
  }

  return {
    sheetWidth,
    sheetHeight,
    columns,
    rows,
    cellWidth,
    cellHeight,
    spacingPx: spacing,
    paddingPx: padding,
    placements,
  };
}

export interface SpriteDrawableItem extends SpriteFrameInputMeta {
  canvas: HTMLCanvasElement;
}

/**
 * Renders packed sprite frames onto a high-precision target canvas matching
 * user dimensions, spacing, padding, alignment, and nearest-neighbor toggle.
 */
export function renderSpriteSheetToCanvas(
  items: SpriteDrawableItem[],
  layout: ComputedSpriteSheetLayout,
  config: Pick<SpriteSheetConfig, "pixelated" | "backgroundHex" | "outputFormat">
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = layout.sheetWidth;
  canvas.height = layout.sheetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to allocate 2D canvas for sprite sheet rendering.");
  }

  ctx.imageSmoothingEnabled = !config.pixelated;

  const isOpaqueJpg = config.outputFormat === "jpeg";
  if (config.backgroundHex !== "transparent" || isOpaqueJpg) {
    ctx.fillStyle =
      config.backgroundHex !== "transparent" ? config.backgroundHex : "#ffffff";
    ctx.fillRect(0, 0, layout.sheetWidth, layout.sheetHeight);
  } else {
    ctx.clearRect(0, 0, layout.sheetWidth, layout.sheetHeight);
  }

  const byId = new Map(items.map((it) => [it.id, it]));
  for (const p of layout.placements) {
    const item = byId.get(p.frameId);
    if (!item) continue;
    ctx.drawImage(
      item.canvas,
      p.srcX,
      p.srcY,
      p.srcWidth,
      p.srcHeight,
      p.drawX,
      p.drawY,
      p.drawWidth,
      p.drawHeight
    );
  }

  return canvas;
}

/**
 * Encodes the rendered sprite sheet canvas to PNG, WebP, JPEG, or AVIF via shared @jsquash codecs.
 */
export async function exportSpriteSheetImage(
  items: SpriteDrawableItem[],
  layout: ComputedSpriteSheetLayout,
  config: SpriteSheetConfig
): Promise<EncodedImageOutput> {
  const canvas = renderSpriteSheetToCanvas(items, layout, config);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas context unavailable for export.");
  }
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return encodeImageDataToFormat(imageData, {
    format: config.outputFormat,
    quality: config.quality,
    lossless: config.lossless || config.outputFormat === "png",
    backgroundHex: config.backgroundHex !== "transparent" ? config.backgroundHex : "#ffffff",
  });
}

/**
 * Generates TexturePacker / Phaser / PixiJS compatible JSON Hash atlas coordinates.
 */
export function generateSpriteAtlasJson(
  layout: ComputedSpriteSheetLayout,
  sheetFilename: string
): string {
  const frames: Record<string, unknown> = {};
  for (const p of layout.placements) {
    const uniqueKey = `${String(p.index).padStart(3, "0")}_${p.name}`;
    frames[uniqueKey] = {
      frame: { x: p.drawX, y: p.drawY, w: p.drawWidth, h: p.drawHeight },
      cell: { x: p.cellX, y: p.cellY, w: p.cellWidth, h: p.cellHeight, col: p.col, row: p.row },
      rotated: false,
      trimmed: p.srcWidth !== p.sourceWidth || p.srcHeight !== p.sourceHeight,
      spriteSourceSize: {
        x: p.drawX - p.cellX,
        y: p.drawY - p.cellY,
        w: p.drawWidth,
        h: p.drawHeight,
      },
      sourceSize: { w: p.sourceWidth, h: p.sourceHeight },
    };
  }

  return JSON.stringify(
    {
      frames,
      meta: {
        app: "LocalMedia Studio Sprite Sheet Generator",
        version: "1.0",
        image: sheetFilename,
        size: { w: layout.sheetWidth, h: layout.sheetHeight },
        grid: {
          columns: layout.columns,
          rows: layout.rows,
          cellWidth: layout.cellWidth,
          cellHeight: layout.cellHeight,
          spacing: layout.spacingPx,
          padding: layout.paddingPx,
        },
        scale: "1",
      },
    },
    null,
    2
  );
}

/**
 * Generates CSS utility rules with background-position offsets for web sprite animations.
 */
export function generateSpriteCss(
  layout: ComputedSpriteSheetLayout,
  sheetFilename: string
): string {
  const lines: string[] = [
    `.sprite {`,
    `  display: inline-block;`,
    `  background-image: url("${sheetFilename}");`,
    `  background-repeat: no-repeat;`,
    `}`,
    "",
  ];

  for (const p of layout.placements) {
    const safeSlug = p.name
      .replace(/\.[^.]+$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-");
    lines.push(
      `.sprite-${p.index}-${safeSlug || "frame"} {`,
      `  width: ${p.cellWidth}px;`,
      `  height: ${p.cellHeight}px;`,
      `  background-position: -${p.cellX}px -${p.cellY}px;`,
      `}`,
      ""
    );
  }

  return lines.join("\n");
}

export function buildSpriteSheetFilename(
  stem: string,
  format: EncodableImageFormat
): string {
  const cleanStem = stem.trim().replace(/\.[^.]+$/, "") || "sprite-sheet";
  return `${cleanStem}.${extensionForImageFormat(format)}`;
}

/**
 * Exposes sprite sheet packing as a composable PipelineStep so workflows like
 * Video Frame Extractor or Image Studio BG Removal can pipe frames straight into an atlas.
 */
export function createSpriteSheetPackStep(
  config: SpriteSheetConfig
): PipelineStep<SpriteDrawableItem[], { layout: ComputedSpriteSheetLayout; encoded: EncodedImageOutput }> {
  return {
    id: "sprite-sheet-pack",
    label: "Pack & Encode Sprite Sheet",
    async execute(items, ctx) {
      if (ctx.signal.aborted) {
        throw new DOMException("Pipeline aborted", "AbortError");
      }
      ctx.onProgress?.(25, "Computing sprite sheet layout...");
      const layout = computeSpriteSheetLayout(items, config);
      ctx.onProgress?.(70, "Encoding sprite sheet image...");
      const encoded = await exportSpriteSheetImage(items, layout, config);
      ctx.onProgress?.(100, "Sprite sheet ready");
      return { layout, encoded };
    },
  };
}

export interface ParsedFilenameSerial {
  hasSerial: boolean;
  primarySerial: number | null;
  tokens: number[];
}

/**
 * Extracts a numeric serial sequence from an uploaded filename stem
 * (ignoring dimension tags like `64x64` or version suffixes like `_v2` when other digits exist).
 */
export function extractFilenameSerial(filename: string): ParsedFilenameSerial {
  const stem = filename.replace(/\.[^.]+$/, "");
  const cleaned = stem
    .replace(/(?:^|[\s_\-(])\d+\s*[xX×]\s*\d+(?=$|[\s_\-)])/gi, " ")
    .replace(/(?:^|[_\-\s])v\d+(?=$|[_\-\s])/gi, " ");

  const cleanedMatches = cleaned.match(/\d+/g);
  const rawMatches = cleanedMatches && cleanedMatches.length > 0 ? cleanedMatches : stem.match(/\d+/g);

  if (!rawMatches || rawMatches.length === 0) {
    return { hasSerial: false, primarySerial: null, tokens: [] };
  }

  const tokens = rawMatches.map((m) => Number.parseInt(m, 10));
  const primarySerial = tokens[tokens.length - 1] ?? null;

  return {
    hasSerial: primarySerial !== null && Number.isFinite(primarySerial),
    primarySerial,
    tokens,
  };
}

/**
 * Scans filenames cleanly:
 * - Files containing serial numbers (e.g. `03`, `30`, `042`, `50`, `0102`) are arranged ascending numerically.
 * - Files without any serial numbers retain their exact original import order cleanly.
 */
export function sortItemsByFilenameSerial<T>(
  items: ReadonlyArray<T>,
  getName: (item: T) => string
): { items: T[]; sortedBySerial: boolean; serialCount: number } {
  const annotated = items.map((item, importIndex) => ({
    item,
    importIndex,
    parsed: extractFilenameSerial(getName(item)),
  }));

  const serialCount = annotated.filter((entry) => entry.parsed.hasSerial).length;
  if (serialCount === 0) {
    return {
      items: [...items],
      sortedBySerial: false,
      serialCount: 0,
    };
  }

  annotated.sort((a, b) => {
    if (a.parsed.hasSerial && !b.parsed.hasSerial) return -1;
    if (!a.parsed.hasSerial && b.parsed.hasSerial) return 1;

    if (a.parsed.hasSerial && b.parsed.hasSerial) {
      const diff = (a.parsed.primarySerial ?? 0) - (b.parsed.primarySerial ?? 0);
      if (diff !== 0) return diff;

      const maxLen = Math.max(a.parsed.tokens.length, b.parsed.tokens.length);
      for (let i = 0; i < maxLen; i += 1) {
        const av = a.parsed.tokens[i] ?? -1;
        const bv = b.parsed.tokens[i] ?? -1;
        if (av !== bv) return av - bv;
      }
    }

    return a.importIndex - b.importIndex;
  });

  return {
    items: annotated.map((entry) => entry.item),
    sortedBySerial: true,
    serialCount,
  };
}
