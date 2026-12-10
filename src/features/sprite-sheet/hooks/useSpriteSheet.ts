"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import type { BackdropHint } from "@/features/images/background-removal/types/background-removal";
import { ImageProcessingEngine } from "@/features/images/services/imageEngine";
import { DEFAULT_IMAGE_OPTIONS } from "@/features/images/types";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import type { EncodedImageOutput } from "@/lib/media/imageEncoder";
import {
  buildSpriteSheetFilename,
  computeSpriteSheetLayout,
  DEFAULT_SPRITE_SHEET_CONFIG,
  deriveAnimationRangesFromFrames,
  detectOpaqueBounds,
  exportSpriteSheetImage,
  generateSpriteAtlasJson,
  generateSpriteCss,
  inferAnimationGroupName,
  sortItemsByBatchAndSerial,
  type SpriteAnimationRange,
  type SpriteDrawableItem,
  type SpriteSheetConfig,
} from "@/lib/media/spriteSheet";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import type { ImageFormat } from "@/types/media";

export interface SpriteFrameItem extends SpriteDrawableItem {
  file?: File;
  sourceBlob?: Blob;
  sourceFormat?: ImageFormat;
  backdropHint?: BackdropHint;
  refinePass?: number;
  objectUrl: string;
}

export interface SpriteExportEstimate {
  sheetBytes: number | null;
  zipBytes: number | null;
  jsonBytes: number | null;
  cssBytes: number | null;
  isCalculating: boolean;
  progress: number;
  stageLabel: string;
  error: string | null;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function decodeBlobToSpriteItem(
  blob: Blob,
  name: string,
  registry: ObjectUrlRegistry
): Promise<SpriteFrameItem> {
  const objectUrl = registry.create(blob);
  let width = 1;
  let height = 1;
  const canvas = document.createElement("canvas");

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      width = Math.max(1, bitmap.width);
      height = Math.max(1, bitmap.height);
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(bitmap, 0, 0);
      bitmap.close();
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  if (canvas.width <= 1 && typeof Image !== "undefined") {
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        width = Math.max(1, img.naturalWidth || 1);
        height = Math.max(1, img.naturalHeight || 1);
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")?.drawImage(img, 0, 0);
        resolve();
      };
      img.onerror = () => reject(new Error(`Unable to decode image ${name}`));
      img.src = objectUrl;
    });
  }

  const ctx = canvas.getContext("2d");
  const imgData = ctx?.getImageData(0, 0, canvas.width, canvas.height);
  const trimBounds = imgData ? detectOpaqueBounds(imgData) : undefined;

  return {
    id: `spr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    width: canvas.width,
    height: canvas.height,
    trimBounds,
    canvas,
    objectUrl,
  };
}

export function useSpriteSheet() {
  const [config, setConfig] = React.useState<SpriteSheetConfig>(
    DEFAULT_SPRITE_SHEET_CONFIG
  );
  const [frames, setFrames] = React.useState<SpriteFrameItem[]>([]);
  const [customAnimations, setCustomAnimations] = React.useState<{
    signature: string;
    ranges: SpriteAnimationRange[];
  } | null>(null);
  const [selectedFrameId, setSelectedFrameId] = React.useState<string | null>(null);
  const [swapSourceIndex, setSwapSourceIndex] = React.useState<number | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isExporting, setIsExporting] = React.useState(false);
  const [isSizeCalculationSuspended, setSizeCalculationSuspended] = React.useState(false);
  const [exportEstimate, setExportEstimate] = React.useState<SpriteExportEstimate>({
    sheetBytes: null,
    zipBytes: null,
    jsonBytes: null,
    cssBytes: null,
    isCalculating: false,
    progress: 0,
    stageLabel: "",
    error: null,
  });
  const [sheetName, setSheetName] = React.useState("sprite-sheet");
  const [serialSortNotice, setSerialSortNotice] = React.useState<string | null>(null);
  const [refiningFrameId, setRefiningFrameId] = React.useState<string | null>(null);

  const registryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const framesRef = React.useRef<SpriteFrameItem[]>([]);
  const refineEngineRef = React.useRef<ImageProcessingEngine | null>(null);
  const refiningRef = React.useRef<string | null>(null);
  const preparedExportRef = React.useRef<{
    sheetKey: string;
    encoded: EncodedImageOutput;
    zipKey: string;
    zipBlob: Blob;
  } | null>(null);

  React.useEffect(() => {
    framesRef.current = frames;
  }, [frames]);

  const getRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!registryRef.current) {
      registryRef.current = new ObjectUrlRegistry();
    }
    return registryRef.current;
  }, []);

  React.useEffect(() => {
    const registry = getRegistry();
    return () => {
      refineEngineRef.current?.dispose();
      refineEngineRef.current = null;
      registry.revokeAll();
    };
  }, [getRegistry]);

  const frameSignature = React.useMemo(
    () => frames.map((f) => `${f.id}:${f.groupName ?? ""}`).join("|"),
    [frames]
  );

  const animations = React.useMemo(() => {
    if (customAnimations && customAnimations.signature === frameSignature) {
      return customAnimations.ranges;
    }
    return deriveAnimationRangesFromFrames(frames);
  }, [customAnimations, frameSignature, frames]);

  const updateConfig = React.useCallback((patch: Partial<SpriteSheetConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const addImageFiles = React.useCallback(
    async (
      files: File[],
      options?: { groupName?: string; replace?: boolean }
    ) => {
      const registry = getRegistry();
      const added: SpriteFrameItem[] = [];
      const rejected: ValidationRejection[] = [];
      const explicitGroup = options?.groupName?.trim();

      for (const file of files) {
        const validation = await validateMediaFile(file, ["image"]);
        if (!validation.ok) {
          rejected.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            fileName: validation.fileName,
            error: validation.error,
          });
          continue;
        }
        try {
          const item = await decodeBlobToSpriteItem(
            file,
            validation.file.sanitizedName,
            registry
          );
          item.file = file;
          item.sourceBlob = file;
          item.sourceFormat = validation.file.detectedFormat as ImageFormat;
          if (explicitGroup) {
            item.groupName = explicitGroup;
          }
          added.push(item);
        } catch {
          rejected.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            fileName: validation.file.sanitizedName,
            error: {
              code: "CORRUPTED_MEDIA",
              message: "Image failed to decode into a sprite frame.",
              recoverable: true,
            },
          });
        }
      }

      if (added.length > 0) {
        if (options?.replace) {
          for (const old of framesRef.current) registry.revoke(old.objectUrl);
        }
        const combined = options?.replace ? added : [...framesRef.current, ...added];
        const arranged = sortItemsByBatchAndSerial(
          combined,
          (f) => f.name,
          (f) => f.groupName
        );
        framesRef.current = arranged.items;
        setFrames(arranged.items);

        setSelectedFrameId((prev) => prev ?? arranged.items[0]?.id ?? added[0]?.id ?? null);
        if (arranged.sortedBySerial && (arranged.items.length > 1 || added.length > 1)) {
          setSerialSortNotice(
            arranged.groupCount > 1
              ? `Auto-arranged ${arranged.serialCount} frames across ${arranged.groupCount} animation batches.`
              : `Auto-arranged ${arranged.serialCount} frame${arranged.serialCount === 1 ? "" : "s"} by filename serial.`
          );
        } else if (options?.replace) {
          setSerialSortNotice(null);
        }
      }
      if (rejected.length > 0) {
        setRejections((prev) => [...prev, ...rejected]);
      }
    },
    [getRegistry]
  );

  const importBlobs = React.useCallback(
    async (
      blobs: ReadonlyArray<{ name: string; blob: Blob; groupName?: string }>,
      replace = true
    ) => {
      if (blobs.length === 0) return;
      const registry = getRegistry();
      const arranged = sortItemsByBatchAndSerial(
        blobs,
        (b) => b.name,
        (b) => b.groupName
      );
      const decoded: SpriteFrameItem[] = [];
      for (const entry of arranged.items) {
        const item = await decodeBlobToSpriteItem(entry.blob, entry.name, registry);
        item.groupName =
          entry.groupName?.trim() || inferAnimationGroupName(entry.name);
        decoded.push(item);
      }

      if (replace) {
        for (const old of framesRef.current) registry.revoke(old.objectUrl);
        framesRef.current = decoded;
        setFrames(decoded);
      } else {
        const merged = sortItemsByBatchAndSerial(
          [...framesRef.current, ...decoded],
          (f) => f.name,
          (f) => f.groupName
        );
        framesRef.current = merged.items;
        setFrames(merged.items);
      }

      setSelectedFrameId((cur) => (replace ? decoded[0]?.id ?? null : cur ?? decoded[0]?.id ?? null));
      if (arranged.sortedBySerial) {
        setSerialSortNotice(
          `Auto-arranged ${arranged.serialCount} frame${arranged.serialCount === 1 ? "" : "s"} by filename serial.`
        );
      }
    },
    [getRegistry]
  );

  const upsertFrameBlob = React.useCallback(
    async (entry: {
      name: string;
      blob: Blob;
      groupName?: string;
      sourceBlob?: Blob;
      backdropHint?: BackdropHint;
      refinePass?: number;
    }) => {
      const registry = getRegistry();
      const item = await decodeBlobToSpriteItem(entry.blob, entry.name, registry);
      item.groupName =
        entry.groupName?.trim() || inferAnimationGroupName(entry.name);
      item.sourceBlob = entry.sourceBlob ?? entry.blob;
      item.sourceFormat = "png";
      item.backdropHint = entry.backdropHint;
      item.refinePass = entry.refinePass;

      const prev = framesRef.current;
      const existingIndex = prev.findIndex((f) => f.name === entry.name);
      let merged: SpriteFrameItem[];
      if (existingIndex >= 0) {
        const old = prev[existingIndex]!;
        if (!entry.sourceBlob && old.sourceBlob) {
          item.sourceBlob = old.sourceBlob;
        }
        if (!entry.backdropHint && old.backdropHint) {
          item.backdropHint = old.backdropHint;
        }
        registry.revoke(old.objectUrl);
        merged = [...prev];
        merged[existingIndex] = item;
      } else {
        merged = [...prev, item];
      }
      const sorted = sortItemsByBatchAndSerial(
        merged,
        (f) => f.name,
        (f) => f.groupName
      ).items;
      framesRef.current = sorted;
      setFrames(sorted);
      setSelectedFrameId((cur) => cur ?? item.id);
    },
    [getRegistry]
  );

  const processSingleFrame = React.useCallback(
    async (
      frameId: string,
      actionMode: "refine" | "retry"
    ): Promise<{ id: string; name: string; blob: Blob; refinePass: number } | null> => {
      if (refiningRef.current) return null;
      const target = framesRef.current.find((f) => f.id === frameId);
      if (!target) return null;

      refiningRef.current = frameId;
      setRefiningFrameId(frameId);
      try {
        const snapshotCurrentOutput = () =>
          new Promise<Blob>((resolve, reject) => {
            target.canvas.toBlob(
              (b) => (b ? resolve(b) : reject(new Error("Could not snapshot sprite frame."))),
              "image/png"
            );
          });

        const originalBlob = target.sourceBlob ?? target.file;
        const inputBlob =
          actionMode === "refine"
            ? await snapshotCurrentOutput()
            : originalBlob ?? (await snapshotCurrentOutput());
        const inputFormat: ImageFormat =
          actionMode === "refine" || !originalBlob ? "png" : (target.sourceFormat ?? "png");

        const nextPass = actionMode === "refine" ? (target.refinePass ?? 0) + 1 : 0;
        const caps = await probeCapabilities();
        if (!refineEngineRef.current) {
          refineEngineRef.current = new ImageProcessingEngine(caps.hardwareConcurrency || 4);
        }
        const frameFile = new File([inputBlob], target.name, {
          type: inputBlob.type || "image/png",
        });

        const result = await refineEngineRef.current.enqueueJob(
          `sprite-${actionMode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          {
            file: frameFile,
            sourceFormat: inputFormat,
            sanitizedName: target.name,
            preferWebGpu: caps.webGpu,
            options: {
              ...DEFAULT_IMAGE_OPTIONS,
              mode: "remove-bg",
              targetFormat: "png",
              lossless: true,
              resizeMode: "original",
              backgroundFill: "transparent",
              backdropHint: target.backdropHint,
              refineMode: actionMode === "refine",
              refinePass: nextPass,
            },
          }
        );

        const nextBackdropHint =
          result.diagnostics?.dominantBorderRgb && result.diagnostics.backdropType
            ? {
                backdropType: result.diagnostics.backdropType as NonNullable<
                  SpriteFrameItem["backdropHint"]
                >["backdropType"],
                dominantBorderRgb: result.diagnostics.dominantBorderRgb,
              }
            : target.backdropHint;

        const outBlob = new Blob([result.buffer], { type: result.outputMime });
        const registry = getRegistry();
        const decoded = await decodeBlobToSpriteItem(outBlob, target.name, registry);

        const updatedItem: SpriteFrameItem = {
          ...decoded,
          id: target.id,
          groupName: target.groupName,
          file: target.file,
          sourceBlob: target.sourceBlob ?? target.file,
          sourceFormat: target.sourceFormat,
          backdropHint: nextBackdropHint,
          refinePass: nextPass,
        };

        setFrames((prev) => {
          const idx = prev.findIndex((f) => f.id === frameId);
          if (idx < 0) {
            registry.revoke(decoded.objectUrl);
            return prev;
          }
          const old = prev[idx]!;
          const oldStillUsed = prev.filter((f) => f.objectUrl === old.objectUrl).length > 1;
          if (!oldStillUsed) {
            registry.revoke(old.objectUrl);
          }
          const next = [...prev];
          next[idx] = updatedItem;
          framesRef.current = next;
          return next;
        });

        return { id: target.id, name: target.name, blob: outBlob, refinePass: nextPass };
      } finally {
        refiningRef.current = null;
        setRefiningFrameId(null);
      }
    },
    [getRegistry]
  );

  const snapshotFrameOutput = React.useCallback(
    async (frameId: string): Promise<{ frame: SpriteFrameItem; blob: Blob } | null> => {
      const target = framesRef.current.find((f) => f.id === frameId);
      if (!target) return null;
      const blob = await new Promise<Blob>((resolve, reject) => {
        target.canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Could not snapshot sprite frame."))),
          "image/png"
        );
      });
      return { frame: target, blob };
    },
    []
  );

  const applyRefinedFrameBlob = React.useCallback(
    async (
      frameId: string,
      refinedBlob: Blob
    ): Promise<{ id: string; name: string; blob: Blob; refinePass: number } | null> => {
      const target = framesRef.current.find((f) => f.id === frameId);
      if (!target) return null;

      const registry = getRegistry();
      const decoded = await decodeBlobToSpriteItem(refinedBlob, target.name, registry);
      const nextPass = (target.refinePass ?? 0) + 1;

      const updatedItem: SpriteFrameItem = {
        ...decoded,
        id: target.id,
        groupName: target.groupName,
        file: target.file,
        sourceBlob: target.sourceBlob ?? target.file,
        sourceFormat: target.sourceFormat,
        backdropHint: target.backdropHint,
        refinePass: nextPass,
      };

      setFrames((prev) => {
        const idx = prev.findIndex((f) => f.id === frameId);
        if (idx < 0) {
          registry.revoke(decoded.objectUrl);
          return prev;
        }
        const old = prev[idx]!;
        const oldStillUsed = prev.filter((f) => f.objectUrl === old.objectUrl).length > 1;
        if (!oldStillUsed) {
          registry.revoke(old.objectUrl);
        }
        const next = [...prev];
        next[idx] = updatedItem;
        framesRef.current = next;
        return next;
      });

      return { id: target.id, name: target.name, blob: refinedBlob, refinePass: nextPass };
    },
    [getRegistry]
  );

  const refineFrame = React.useCallback(
    (frameId: string) => processSingleFrame(frameId, "refine"),
    [processSingleFrame]
  );

  const retryFrame = React.useCallback(
    (frameId: string) => processSingleFrame(frameId, "retry"),
    [processSingleFrame]
  );

  const markAutoSerialSorted = React.useCallback(
    (entries: ReadonlyArray<{ name: string; groupName?: string }>) => {
      const arranged = sortItemsByBatchAndSerial(
        entries,
        (f) => f.name,
        (f) => f.groupName
      );
      if (arranged.sortedBySerial && arranged.items.length > 1) {
        setSerialSortNotice(
          `Auto-arranged ${arranged.serialCount} frame${arranged.serialCount === 1 ? "" : "s"} by filename serial.`
        );
      } else {
        setSerialSortNotice(null);
      }
    },
    []
  );

  const swapFrames = React.useCallback((indexA: number, indexB: number) => {
    if (indexA === indexB) {
      setSwapSourceIndex(null);
      return;
    }
    setFrames((prev) => {
      if (
        indexA < 0 ||
        indexB < 0 ||
        indexA >= prev.length ||
        indexB >= prev.length
      ) {
        return prev;
      }
      const copy = [...prev];
      const temp = copy[indexA]!;
      copy[indexA] = copy[indexB]!;
      copy[indexB] = temp;
      return copy;
    });
    setSwapSourceIndex(null);
  }, []);

  const handleTileSwapAction = React.useCallback(
    (index: number) => {
      if (swapSourceIndex === null) {
        setSwapSourceIndex(index);
        return;
      }
      swapFrames(swapSourceIndex, index);
    },
    [swapSourceIndex, swapFrames]
  );

  const moveFrame = React.useCallback((index: number, delta: -1 | 1) => {
    setFrames((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index]!;
      copy[index] = copy[target]!;
      copy[target] = temp;
      return copy;
    });
    setSwapSourceIndex(null);
  }, []);

  const duplicateFrame = React.useCallback(
    (index: number) => {
      setFrames((prev) => {
        const src = prev[index];
        if (!src) return prev;
        const clone: SpriteFrameItem = {
          ...src,
          id: `spr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        };
        const next = [...prev];
        next.splice(index + 1, 0, clone);
        return next;
      });
    },
    []
  );

  const removeFrame = React.useCallback(
    (id: string) => {
      const registry = getRegistry();
      setFrames((prev) => {
        const target = prev.find((f) => f.id === id);
        const stillUsed = prev.filter((f) => f.objectUrl === target?.objectUrl).length > 1;
        if (target && !stillUsed) {
          registry.revoke(target.objectUrl);
        }
        return prev.filter((f) => f.id !== id);
      });
      setSwapSourceIndex(null);
    },
    [getRegistry]
  );

  const reverseFrames = React.useCallback(() => {
    setFrames((prev) => [...prev].reverse());
    setSwapSourceIndex(null);
  }, []);

  const shiftFrames = React.useCallback((delta: -1 | 1) => {
    setFrames((prev) => {
      if (prev.length <= 1) return prev;
      const copy = [...prev];
      if (delta === -1) {
        const first = copy.shift()!;
        copy.push(first);
      } else {
        const last = copy.pop()!;
        copy.unshift(last);
      }
      return copy;
    });
    setSwapSourceIndex(null);
  }, []);

  const bounceFrames = React.useCallback(() => {
    setFrames((prev) => {
      if (prev.length < 2) return prev;
      const middleRev = prev.slice(1, prev.length - 1).reverse();
      const tail = middleRev.length > 0 ? middleRev : [prev[0]!];
      return [
        ...prev,
        ...tail.map((item) => ({
          ...item,
          id: `spr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        })),
      ];
    });
    setSwapSourceIndex(null);
  }, []);

  const sortFramesBySerial = React.useCallback(() => {
    const arranged = sortItemsByBatchAndSerial(
      framesRef.current,
      (f) => f.name,
      (f) => f.groupName
    );
    framesRef.current = arranged.items;
    setFrames(arranged.items);
    if (arranged.sortedBySerial) {
      setSerialSortNotice(
        arranged.groupCount > 1
          ? `Arranged ${arranged.serialCount} frames across ${arranged.groupCount} animation batches.`
          : `Arranged ${arranged.serialCount} frame${arranged.serialCount === 1 ? "" : "s"} by filename serial.`
      );
    } else {
      setSerialSortNotice("No filename serial numbers found — kept current order.");
    }
    setSwapSourceIndex(null);
  }, []);

  const clearFrames = React.useCallback(() => {
    getRegistry().revokeAll();
    framesRef.current = [];
    setFrames([]);
    setCustomAnimations(null);
    setSelectedFrameId(null);
    setSwapSourceIndex(null);
    setSerialSortNotice(null);
  }, [getRegistry]);

  const addAnimationRange = React.useCallback(() => {
    if (frames.length === 0) return;
    const base =
      customAnimations && customAnimations.signature === frameSignature
        ? customAnimations.ranges
        : deriveAnimationRangesFromFrames(frames);
    setCustomAnimations({
      signature: frameSignature,
      ranges: [
        ...base,
        {
          id: `anim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: `anim_${base.length + 1}`,
          startFrame: 0,
          endFrame: frames.length - 1,
          fps: 12,
        },
      ],
    });
  }, [frames, customAnimations, frameSignature]);

  const updateAnimationRange = React.useCallback(
    (id: string, patch: Partial<SpriteAnimationRange>) => {
      const base =
        customAnimations && customAnimations.signature === frameSignature
          ? customAnimations.ranges
          : deriveAnimationRangesFromFrames(frames);
      setCustomAnimations({
        signature: frameSignature,
        ranges: base.map((a) => (a.id === id ? { ...a, ...patch } : a)),
      });
    },
    [frames, customAnimations, frameSignature]
  );

  const removeAnimationRange = React.useCallback(
    (id: string) => {
      const base =
        customAnimations && customAnimations.signature === frameSignature
          ? customAnimations.ranges
          : deriveAnimationRangesFromFrames(frames);
      setCustomAnimations({
        signature: frameSignature,
        ranges: base.filter((a) => a.id !== id),
      });
    },
    [frames, customAnimations, frameSignature]
  );

  const resetAnimationRangesFromBatches = React.useCallback(() => {
    setCustomAnimations(null);
  }, []);

  const layout = React.useMemo(
    () => computeSpriteSheetLayout(frames, config),
    [frames, config]
  );

  const atlasJsonPreview = React.useMemo(() => {
    if (frames.length === 0) return "";
    const sheetFile = buildSpriteSheetFilename(sheetName, config.outputFormat);
    return generateSpriteAtlasJson(layout, sheetFile, animations);
  }, [frames.length, layout, sheetName, config.outputFormat, animations]);

  const sheetKey = React.useMemo(() => {
    if (frames.length === 0) return "";
    const frameParts = frames
      .map((f) => `${f.id}:${f.width}x${f.height}:${f.groupName ?? ""}`)
      .join("|");
    return JSON.stringify({
      frames: frameParts,
      layoutMode: config.layoutMode,
      columns: config.columns,
      rows: config.rows,
      sheetWidthPx: config.sheetWidthPx,
      sheetHeightPx: config.sheetHeightPx,
      cellWidthPx: config.cellWidthPx,
      cellHeightPx: config.cellHeightPx,
      spacingPx: config.spacingPx,
      paddingPx: config.paddingPx,
      alignment: config.alignment,
      fitMode: config.fitMode,
      trimTransparent: config.trimTransparent,
      pixelated: config.pixelated,
      alignAnimationsToNewRows: Boolean(config.alignAnimationsToNewRows),
      backgroundHex: config.backgroundHex,
      outputFormat: config.outputFormat,
      quality: config.quality,
      lossless: config.lossless,
    });
  }, [frames, config]);

  const zipKey = React.useMemo(() => {
    if (!sheetKey) return "";
    const animKey = animations
      .map((a) => `${a.id}:${a.name}:${a.startFrame}-${a.endFrame}:${a.fps ?? 12}`)
      .join("|");
    return `${sheetKey}::${sheetName.trim() || "sprite-sheet"}::${animKey}`;
  }, [sheetKey, sheetName, animations]);

  // Recalculate exact finalized Sprite Sheet & ZIP bundle byte sizes whenever format,
  // quality, layout, or frame order changes (disabling downloads while calculating).
  React.useEffect(() => {
    if (frames.length === 0 || !sheetKey) {
      preparedExportRef.current = null;
      setExportEstimate({
        sheetBytes: null,
        zipBytes: null,
        jsonBytes: null,
        cssBytes: null,
        isCalculating: false,
        progress: 0,
        stageLabel: "",
        error: null,
      });
      return;
    }

    if (isSizeCalculationSuspended) {
      preparedExportRef.current = null;
      setExportEstimate({
        sheetBytes: null,
        zipBytes: null,
        jsonBytes: null,
        cssBytes: null,
        isCalculating: false,
        progress: 0,
        stageLabel: "",
        error: null,
      });
      return;
    }

    if (preparedExportRef.current?.zipKey === zipKey) {
      return;
    }

    let cancelled = false;
    const formatUpper = config.outputFormat.toUpperCase();
    const qualityTag = config.outputFormat !== "png" ? ` (${config.quality}%)` : "";

    setExportEstimate((prev) => ({
      ...prev,
      isCalculating: true,
      progress: 15,
      stageLabel: `Calculating ${formatUpper}${qualityTag} file size...`,
      error: null,
    }));

    const timer = setTimeout(() => {
      void (async () => {
        try {
          let encoded: EncodedImageOutput;
          if (preparedExportRef.current?.sheetKey === sheetKey) {
            encoded = preparedExportRef.current.encoded;
          } else {
            if (cancelled) return;
            setExportEstimate((prev) => ({
              ...prev,
              isCalculating: true,
              progress: 45,
              stageLabel: `Encoding ${formatUpper}${qualityTag} sprite sheet...`,
            }));
            encoded = await exportSpriteSheetImage(frames, layout, config);
          }

          if (cancelled) return;
          setExportEstimate((prev) => ({
            ...prev,
            isCalculating: true,
            progress: 82,
            stageLabel: "Calculating ZIP bundle size...",
          }));

          const cleanStem = sheetName.trim() || "sprite-sheet";
          const sheetFile = buildSpriteSheetFilename(cleanStem, config.outputFormat);
          const atlasJson = generateSpriteAtlasJson(layout, sheetFile, animations);
          const cssMap = generateSpriteCss(layout, sheetFile);
          const jsonBlob = new Blob([atlasJson], { type: "application/json" });
          const cssBlob = new Blob([cssMap], { type: "text/css" });

          const zipBlob = await createStreamingZip([
            { filename: sheetFile, blob: encoded.blob, compress: false },
            { filename: `${cleanStem}-atlas.json`, blob: jsonBlob, compress: true },
            { filename: `${cleanStem}.css`, blob: cssBlob, compress: true },
          ]);

          if (cancelled) return;
          preparedExportRef.current = {
            sheetKey,
            encoded,
            zipKey,
            zipBlob,
          };

          setExportEstimate({
            sheetBytes: encoded.blob.size,
            zipBytes: zipBlob.size,
            jsonBytes: jsonBlob.size,
            cssBytes: cssBlob.size,
            isCalculating: false,
            progress: 100,
            stageLabel: "Size ready",
            error: null,
          });
        } catch (err) {
          if (cancelled) return;
          setExportEstimate((prev) => ({
            ...prev,
            isCalculating: false,
            progress: 0,
            stageLabel: "",
            error: err instanceof Error ? err.message : "Could not calculate output size.",
          }));
        }
      })();
    }, 160);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [frames, layout, config, sheetName, animations, sheetKey, zipKey, isSizeCalculationSuspended]);

  const downloadSheetImage = React.useCallback(async () => {
    if (frames.length === 0) return;
    setIsExporting(true);
    try {
      const cached =
        preparedExportRef.current?.sheetKey === sheetKey
          ? preparedExportRef.current.encoded
          : null;
      const encoded = cached ?? (await exportSpriteSheetImage(frames, layout, config));
      const filename = buildSpriteSheetFilename(sheetName, config.outputFormat);
      triggerDownload(encoded.blob, filename);
    } finally {
      setIsExporting(false);
    }
  }, [frames, layout, config, sheetName, sheetKey]);

  const downloadAtlasJson = React.useCallback(() => {
    if (frames.length === 0) return;
    const sheetFile = buildSpriteSheetFilename(sheetName, config.outputFormat);
    const json = generateSpriteAtlasJson(layout, sheetFile, animations);
    triggerDownload(
      new Blob([json], { type: "application/json" }),
      `${sheetName.trim() || "sprite-sheet"}.json`
    );
  }, [frames.length, layout, sheetName, config.outputFormat, animations]);

  const downloadCssMap = React.useCallback(() => {
    if (frames.length === 0) return;
    const sheetFile = buildSpriteSheetFilename(sheetName, config.outputFormat);
    const css = generateSpriteCss(layout, sheetFile);
    triggerDownload(
      new Blob([css], { type: "text/css" }),
      `${sheetName.trim() || "sprite-sheet"}.css`
    );
  }, [frames.length, layout, sheetName, config.outputFormat]);

  const downloadBundleZip = React.useCallback(async () => {
    if (frames.length === 0) return;
    setIsExporting(true);
    try {
      const cleanStem = sheetName.trim() || "sprite-sheet";
      if (preparedExportRef.current?.zipKey === zipKey) {
        triggerDownload(preparedExportRef.current.zipBlob, `${cleanStem}-bundle.zip`);
        return;
      }

      const encoded =
        preparedExportRef.current?.sheetKey === sheetKey
          ? preparedExportRef.current.encoded
          : await exportSpriteSheetImage(frames, layout, config);
      const sheetFile = buildSpriteSheetFilename(cleanStem, config.outputFormat);
      const atlasJson = generateSpriteAtlasJson(layout, sheetFile, animations);
      const cssMap = generateSpriteCss(layout, sheetFile);

      const zipBlob = await createStreamingZip([
        { filename: sheetFile, blob: encoded.blob, compress: false },
        {
          filename: `${cleanStem}-atlas.json`,
          blob: new Blob([atlasJson], { type: "application/json" }),
          compress: true,
        },
        {
          filename: `${cleanStem}.css`,
          blob: new Blob([cssMap], { type: "text/css" }),
          compress: true,
        },
      ]);
      triggerDownload(zipBlob, `${cleanStem}-bundle.zip`);
    } finally {
      setIsExporting(false);
    }
  }, [frames, layout, config, sheetName, animations, sheetKey, zipKey]);

  return {
    config,
    updateConfig,
    frames,
    animations,
    addAnimationRange,
    updateAnimationRange,
    removeAnimationRange,
    resetAnimationRangesFromBatches,
    atlasJsonPreview,
    layout,
    sheetName,
    setSheetName,
    selectedFrameId,
    setSelectedFrameId,
    swapSourceIndex,
    setSwapSourceIndex,
    handleTileSwapAction,
    swapFrames,
    moveFrame,
    duplicateFrame,
    removeFrame,
    reverseFrames,
    shiftFrames,
    bounceFrames,
    sortFramesBySerial,
    serialSortNotice,
    clearFrames,
    addImageFiles,
    importBlobs,
    upsertFrameBlob,
    snapshotFrameOutput,
    applyRefinedFrameBlob,
    refineFrame,
    retryFrame,
    refiningFrameId,
    markAutoSerialSorted,
    rejections,
    dismissRejection: (id: string) =>
      setRejections((prev) => prev.filter((r) => r.id !== id)),
    dismissAllRejections: () => setRejections([]),
    isExporting,
    exportEstimate,
    setSizeCalculationSuspended,
    isSizeCalculationSuspended,
    downloadSheetImage,
    downloadAtlasJson,
    downloadCssMap,
    downloadBundleZip,
  };
}
