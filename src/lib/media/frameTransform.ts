import type { PipelineStep } from "@/lib/pipeline/pipelineComposer";

export type FrameAspectPreset =
  | "original"
  | "square"
  | "horizontal"
  | "vertical"
  | "semi-vertical"
  | "portrait-3-4"
  | "banner"
  | "cinema-banner"
  | "classic"
  | "custom";

export type FrameFitMode = "crop" | "contain" | "stretch";

export interface AspectPresetSpec {
  id: FrameAspectPreset;
  label: string;
  ratioLabel: string;
  aspectRatio: number | null; // width / height, null for original/custom
  category: "source" | "square" | "horizontal" | "vertical" | "banner" | "custom";
}

export const FRAME_ASPECT_PRESETS: AspectPresetSpec[] = [
  {
    id: "original",
    label: "Original",
    ratioLabel: "Source",
    aspectRatio: null,
    category: "source",
  },
  {
    id: "square",
    label: "Square",
    ratioLabel: "1:1",
    aspectRatio: 1,
    category: "square",
  },
  {
    id: "horizontal",
    label: "Horizontal",
    ratioLabel: "16:9",
    aspectRatio: 16 / 9,
    category: "horizontal",
  },
  {
    id: "classic",
    label: "Classic",
    ratioLabel: "4:3",
    aspectRatio: 4 / 3,
    category: "horizontal",
  },
  {
    id: "vertical",
    label: "Vertical",
    ratioLabel: "9:16",
    aspectRatio: 9 / 16,
    category: "vertical",
  },
  {
    id: "semi-vertical",
    label: "Semi-Vertical",
    ratioLabel: "4:5",
    aspectRatio: 4 / 5,
    category: "vertical",
  },
  {
    id: "portrait-3-4",
    label: "Editorial Vertical",
    ratioLabel: "3:4",
    aspectRatio: 3 / 4,
    category: "vertical",
  },
  {
    id: "banner",
    label: "Banner",
    ratioLabel: "3:1",
    aspectRatio: 3,
    category: "banner",
  },
  {
    id: "cinema-banner",
    label: "Ultra-Wide Banner",
    ratioLabel: "21:9",
    aspectRatio: 21 / 9,
    category: "banner",
  },
  {
    id: "custom",
    label: "Custom Frame",
    ratioLabel: "Custom",
    aspectRatio: null,
    category: "custom",
  },
];

export interface FrameTransformConfig {
  preset: FrameAspectPreset;
  fitMode: FrameFitMode;
  maxEdgePx: number | null; // null keeps highest natural resolution inside preset
  customWidth?: number;
  customHeight?: number;
  focusX: number; // 0..1 horizontal crop alignment (0.5 = centered)
  focusY: number; // 0..1 vertical crop alignment (0.5 = centered)
  padColor?: string;
}

export interface ComputedFrameGeometry {
  outputWidth: number;
  outputHeight: number;
  srcX: number;
  srcY: number;
  srcWidth: number;
  srcHeight: number;
  dstX: number;
  dstY: number;
  dstWidth: number;
  dstHeight: number;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5;
}

/**
 * Resolves exact target dimensions and source crop/destination fit coordinates
 * for converting any video/image aspect ratio (e.g., 3:5 vertical -> 1:1 square
 * or 3:1 banner) without unintended stretching unless explicitly requested.
 */
export function computeFrameGeometry(
  sourceWidth: number,
  sourceHeight: number,
  config: FrameTransformConfig
): ComputedFrameGeometry {
  const safeW = Math.max(2, Math.round(sourceWidth));
  const safeH = Math.max(2, Math.round(sourceHeight));
  const fx = clamp01(config.focusX);
  const fy = clamp01(config.focusY);

  let outW = safeW;
  let outH = safeH;

  if (config.preset === "custom") {
    const cw = config.customWidth && config.customWidth > 0 ? Math.round(config.customWidth) : safeW;
    const ch = config.customHeight && config.customHeight > 0 ? Math.round(config.customHeight) : safeH;
    outW = Math.max(16, Math.min(8192, cw));
    outH = Math.max(16, Math.min(8192, ch));
  } else {
    const spec = FRAME_ASPECT_PRESETS.find((p) => p.id === config.preset);
    const targetRatio = spec?.aspectRatio ?? null;

    if (targetRatio !== null) {
      if (config.fitMode === "crop") {
        // Maximize retained pixels inside the source frame before scaling
        const srcRatio = safeW / safeH;
        if (srcRatio > targetRatio) {
          outH = safeH;
          outW = Math.max(16, Math.round(safeH * targetRatio));
        } else {
          outW = safeW;
          outH = Math.max(16, Math.round(safeW / targetRatio));
        }
      } else {
        // Contain/stretch preserves longest source edge
        const srcRatio = safeW / safeH;
        if (srcRatio > targetRatio) {
          outW = safeW;
          outH = Math.max(16, Math.round(safeW / targetRatio));
        } else {
          outH = safeH;
          outW = Math.max(16, Math.round(safeH * targetRatio));
        }
      }
    }
  }

  // Apply optional max edge ceiling proportionally
  if (config.maxEdgePx && config.maxEdgePx > 0) {
    const curMax = Math.max(outW, outH);
    if (curMax > config.maxEdgePx) {
      const scale = config.maxEdgePx / curMax;
      outW = Math.max(16, Math.round(outW * scale));
      outH = Math.max(16, Math.round(outH * scale));
    }
  }

  // Compute source crop rectangle vs destination placement
  if (config.fitMode === "stretch") {
    return {
      outputWidth: outW,
      outputHeight: outH,
      srcX: 0,
      srcY: 0,
      srcWidth: safeW,
      srcHeight: safeH,
      dstX: 0,
      dstY: 0,
      dstWidth: outW,
      dstHeight: outH,
    };
  }

  const outRatio = outW / outH;
  const srcRatio = safeW / safeH;

  if (config.fitMode === "crop") {
    let cropW = safeW;
    let cropH = safeH;
    if (srcRatio > outRatio) {
      cropH = safeH;
      cropW = Math.max(1, Math.min(safeW, Math.round(safeH * outRatio)));
    } else if (srcRatio < outRatio) {
      cropW = safeW;
      cropH = Math.max(1, Math.min(safeH, Math.round(safeW / outRatio)));
    }
    const maxOffsetX = Math.max(0, safeW - cropW);
    const maxOffsetY = Math.max(0, safeH - cropH);

    return {
      outputWidth: outW,
      outputHeight: outH,
      srcX: Math.round(maxOffsetX * fx),
      srcY: Math.round(maxOffsetY * fy),
      srcWidth: cropW,
      srcHeight: cropH,
      dstX: 0,
      dstY: 0,
      dstWidth: outW,
      dstHeight: outH,
    };
  }

  // "contain": fit entire source frame cleanly inside target dimensions with padding
  let drawW = outW;
  let drawH = outH;
  if (srcRatio > outRatio) {
    drawW = outW;
    drawH = Math.max(1, Math.round(outW / srcRatio));
  } else {
    drawH = outH;
    drawW = Math.max(1, Math.round(outH * srcRatio));
  }
  return {
    outputWidth: outW,
    outputHeight: outH,
    srcX: 0,
    srcY: 0,
    srcWidth: safeW,
    srcHeight: safeH,
    dstX: Math.round((outW - drawW) / 2),
    dstY: Math.round((outH - drawH) / 2),
    dstWidth: drawW,
    dstHeight: drawH,
  };
}

/**
 * Draws a source canvas/video/bitmap onto an RGBA ImageData buffer using the
 * exact computed aspect-ratio crop/fit geometry.
 */
export function renderTransformedFrameToImageData(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  config: FrameTransformConfig
): ImageData {
  const geom = computeFrameGeometry(sourceWidth, sourceHeight, config);
  const canvas =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(geom.outputWidth, geom.outputHeight)
      : (() => {
          const el = document.createElement("canvas");
          el.width = geom.outputWidth;
          el.height = geom.outputHeight;
          return el;
        })();

  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable for frame transformation.");
  }

  if (config.fitMode === "contain" && config.padColor && config.padColor !== "transparent") {
    ctx.fillStyle = config.padColor;
    ctx.fillRect(0, 0, geom.outputWidth, geom.outputHeight);
  } else {
    ctx.clearRect(0, 0, geom.outputWidth, geom.outputHeight);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    source,
    geom.srcX,
    geom.srcY,
    geom.srcWidth,
    geom.srcHeight,
    geom.dstX,
    geom.dstY,
    geom.dstWidth,
    geom.dstHeight
  );

  return ctx.getImageData(0, 0, geom.outputWidth, geom.outputHeight);
}

/**
 * Reusable composable pipeline step wrapping frame aspect/crop transformation
 * for arbitrary multi-step feature workflows.
 */
export function createFrameCropTransformStep(
  config: FrameTransformConfig
): PipelineStep<{ source: CanvasImageSource; width: number; height: number }, ImageData> {
  return {
    id: `frame-transform:${config.preset}:${config.fitMode}`,
    label: `Reframe & Crop (${config.preset})`,
    async execute(input) {
      return renderTransformedFrameToImageData(
        input.source,
        input.width,
        input.height,
        config
      );
    },
  };
}
