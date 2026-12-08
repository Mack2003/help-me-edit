import { detectFineDetailBackdropScene } from "@/lib/background-removal/maskMath";
import type { VideoBackgroundDetection, VideoBgKind } from "../types/videoBg";

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function lumaOf(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function normalizedChroma(r: number, g: number, b: number): [number, number] {
  const sum = r + g + b + 1e-3;
  return [r / sum, g / sum];
}

function medianNumber(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/**
 * Analyzes perimeter/corner pixels across sampled video keyframes to classify
 * backdrop type, dominant background color, uniformity, and lighting variance.
 */
export function detectVideoBackground(
  framesRgba: Uint8ClampedArray[],
  width: number,
  height: number
): VideoBackgroundDetection {
  if (framesRgba.length === 0 || width < 4 || height < 4) {
    return {
      backgroundType: "complex",
      dominantRgb: [0, 0, 0],
      dominantHex: "#000000",
      uniformity: 0,
      lightingVariation: 1,
      recommendedMethod: "ai",
      reasoning: "Insufficient frame data; defaulting to general AI segmentation.",
    };
  }

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const marginX = Math.max(2, Math.floor(width * 0.06));
  const marginY = Math.max(2, Math.floor(height * 0.06));
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));

  // Corner luminance tracking to catch uneven studio lighting / shadows
  const cornerLumas: number[][] = [[], [], [], []];
  const cw = Math.max(2, Math.floor(width * 0.08));
  const ch = Math.max(2, Math.floor(height * 0.08));

  for (const rgba of framesRgba) {
    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        if (x < marginX || x >= width - marginX || y < marginY || y >= height - marginY) {
          const p = (y * width + x) * 4;
          const r = rgba[p] ?? 0;
          const g = rgba[p + 1] ?? 0;
          const b = rgba[p + 2] ?? 0;
          rs.push(r);
          gs.push(g);
          bs.push(b);

          if (x < cw && y < ch) cornerLumas[0]!.push(lumaOf(r, g, b));
          else if (x >= width - cw && y < ch) cornerLumas[1]!.push(lumaOf(r, g, b));
          else if (x < cw && y >= height - ch) cornerLumas[2]!.push(lumaOf(r, g, b));
          else if (x >= width - cw && y >= height - ch) cornerLumas[3]!.push(lumaOf(r, g, b));
        }
      }
    }
  }

  const domR = Math.round(medianNumber(rs));
  const domG = Math.round(medianNumber(gs));
  const domB = Math.round(medianNumber(bs));
  const [domCr, domCg] = normalizedChroma(domR, domG, domB);

  // Measure chromaticity uniformity separately from brightness variation so uneven
  // green-screen lighting still classifies cleanly as a chroma backdrop!
  let chromaDevSum = 0;
  let lumaDevSum = 0;
  const domLuma = lumaOf(domR, domG, domB);
  const sampleCount = Math.max(1, rs.length);

  for (let i = 0; i < rs.length; i++) {
    const r = rs[i]!;
    const g = gs[i]!;
    const b = bs[i]!;
    const [cr, cg] = normalizedChroma(r, g, b);
    chromaDevSum += Math.hypot(cr - domCr, cg - domCg);
    lumaDevSum += Math.abs(lumaOf(r, g, b) - domLuma);
  }

  const meanChromaDev = chromaDevSum / sampleCount;
  const meanLumaDev = lumaDevSum / sampleCount;
  const cornerMeans = cornerLumas
    .filter((arr) => arr.length > 0)
    .map((arr) => arr.reduce((a, b) => a + b, 0) / arr.length);
  const cornerSpread =
    cornerMeans.length >= 2
      ? Math.max(...cornerMeans) - Math.min(...cornerMeans)
      : 0;

  const lightingVariation = Math.max(
    0,
    Math.min(1, Math.max(meanLumaDev * 3.5, cornerSpread * 1.8))
  );
  // Chromaticity consistency carries higher weight than raw brightness
  const chromaConsistency = Math.max(0, Math.min(1, 1 - meanChromaDev * 7.5));
  const uniformity = Math.max(
    0,
    Math.min(1, chromaConsistency * 0.72 + (1 - Math.min(1, meanLumaDev * 3)) * 0.28)
  );

  let backgroundType: VideoBgKind = "complex";
  if (chromaConsistency >= 0.72) {
    if (domG > 60 && domG > domR * 1.22 && domG > domB * 1.22) {
      backgroundType = "green-screen";
    } else if (domB > 60 && domB > domR * 1.22 && domB > domG * 1.12) {
      backgroundType = "blue-screen";
    } else if (uniformity >= 0.74) {
      backgroundType = "uniform";
    }
  }

  const fineDetailReport = detectFineDetailBackdropScene(framesRgba[0]!, width, height);
  const hasFineDetailSubject = fineDetailReport.isFineDetailScene;

  const isChromaCandidate =
    backgroundType === "green-screen" ||
    backgroundType === "blue-screen" ||
    hasFineDetailSubject ||
    (backgroundType === "uniform" && uniformity >= 0.78);

  const recommendedMethod = isChromaCandidate ? "chroma-key" : "ai";
  const reasoning =
    hasFineDetailSubject
      ? "Detected fine text or thin high-contrast detail over uniform/shaded page; outline- & detail-preserving removal selected."
      : backgroundType === "green-screen"
        ? lightingVariation > 0.22
          ? "Detected green screen with uneven lighting/shadows; foreground-protected Chroma Key is recommended."
          : "Detected consistent green screen; foreground-protected Chroma Key is recommended."
        : backgroundType === "blue-screen"
          ? "Detected blue screen; foreground-protected Chroma Key is recommended."
          : backgroundType === "uniform"
            ? "Detected uniform backdrop; Chroma Key or AI segmentation will isolate the subject cleanly."
            : "Detected complex or textured background; AI object segmentation is recommended.";

  return {
    backgroundType,
    dominantRgb: [domR, domG, domB],
    dominantHex: rgbToHex(domR, domG, domB),
    uniformity: Number(uniformity.toFixed(3)),
    lightingVariation: Number(lightingVariation.toFixed(3)),
    hasFineDetailSubject,
    recommendedMethod,
    reasoning,
  };
}
