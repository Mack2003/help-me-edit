"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import {
  buildSpriteSheetFilename,
  computeSpriteSheetLayout,
  DEFAULT_SPRITE_SHEET_CONFIG,
  detectOpaqueBounds,
  exportSpriteSheetImage,
  generateSpriteAtlasJson,
  generateSpriteCss,
  sortItemsByFilenameSerial,
  type SpriteDrawableItem,
  type SpriteSheetConfig,
} from "@/lib/media/spriteSheet";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";

export interface SpriteFrameItem extends SpriteDrawableItem {
  file?: File;
  objectUrl: string;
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
  const [selectedFrameId, setSelectedFrameId] = React.useState<string | null>(null);
  const [swapSourceIndex, setSwapSourceIndex] = React.useState<number | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isExporting, setIsExporting] = React.useState(false);
  const [sheetName, setSheetName] = React.useState("sprite-sheet");
  const [serialSortNotice, setSerialSortNotice] = React.useState<string | null>(null);

  const registryRef = React.useRef<ObjectUrlRegistry | null>(null);

  const getRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!registryRef.current) {
      registryRef.current = new ObjectUrlRegistry();
    }
    return registryRef.current;
  }, []);

  React.useEffect(() => {
    const registry = getRegistry();
    return () => {
      registry.revokeAll();
    };
  }, [getRegistry]);

  const updateConfig = React.useCallback((patch: Partial<SpriteSheetConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const addImageFiles = React.useCallback(
    async (files: File[]) => {
      const registry = getRegistry();
      const added: SpriteFrameItem[] = [];
      const rejected: ValidationRejection[] = [];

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
        const arranged = sortItemsByFilenameSerial(added, (f) => f.name);
        setFrames((prev) => [...prev, ...arranged.items]);
        setSelectedFrameId((prev) => prev ?? arranged.items[0]?.id ?? null);
        if (arranged.sortedBySerial && added.length > 1) {
          setSerialSortNotice(
            `Auto-arranged ${arranged.serialCount} frame${arranged.serialCount === 1 ? "" : "s"} by filename serial.`
          );
        } else {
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
    async (blobs: ReadonlyArray<{ name: string; blob: Blob }>, replace = true) => {
      if (blobs.length === 0) return;
      const registry = getRegistry();
      const arranged = sortItemsByFilenameSerial(blobs, (b) => b.name);
      const decoded: SpriteFrameItem[] = [];
      for (const entry of arranged.items) {
        const item = await decodeBlobToSpriteItem(entry.blob, entry.name, registry);
        decoded.push(item);
      }
      setFrames((prev) => {
        if (replace) {
          for (const old of prev) registry.revoke(old.objectUrl);
          return decoded;
        }
        return [...prev, ...decoded];
      });
      setSelectedFrameId(decoded[0]?.id ?? null);
      if (arranged.sortedBySerial) {
        setSerialSortNotice(
          `Auto-arranged ${arranged.serialCount} frame${arranged.serialCount === 1 ? "" : "s"} by filename serial.`
        );
      }
    },
    [getRegistry]
  );

  const upsertFrameBlob = React.useCallback(
    async (entry: { name: string; blob: Blob }) => {
      const registry = getRegistry();
      const item = await decodeBlobToSpriteItem(entry.blob, entry.name, registry);

      setFrames((prev) => {
        const existingIndex = prev.findIndex((f) => f.name === entry.name);
        let merged: SpriteFrameItem[];
        if (existingIndex >= 0) {
          const old = prev[existingIndex]!;
          registry.revoke(old.objectUrl);
          merged = [...prev];
          merged[existingIndex] = item;
        } else {
          merged = [...prev, item];
        }
        return sortItemsByFilenameSerial(merged, (f) => f.name).items;
      });

      setSelectedFrameId((cur) => cur ?? item.id);
    },
    [getRegistry]
  );

  const markAutoSerialSorted = React.useCallback(
    (entries: ReadonlyArray<{ name: string }>) => {
      const arranged = sortItemsByFilenameSerial(entries, (f) => f.name);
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
    setFrames((prev) => {
      const arranged = sortItemsByFilenameSerial(prev, (f) => f.name);
      if (arranged.sortedBySerial) {
        setSerialSortNotice(
          `Arranged ${arranged.serialCount} frame${arranged.serialCount === 1 ? "" : "s"} by filename serial.`
        );
      } else {
        setSerialSortNotice("No filename serial numbers found — kept current order.");
      }
      return arranged.items;
    });
    setSwapSourceIndex(null);
  }, []);

  const clearFrames = React.useCallback(() => {
    getRegistry().revokeAll();
    setFrames([]);
    setSelectedFrameId(null);
    setSwapSourceIndex(null);
    setSerialSortNotice(null);
  }, [getRegistry]);

  const layout = React.useMemo(
    () => computeSpriteSheetLayout(frames, config),
    [frames, config]
  );

  const downloadSheetImage = React.useCallback(async () => {
    if (frames.length === 0) return;
    setIsExporting(true);
    try {
      const encoded = await exportSpriteSheetImage(frames, layout, config);
      const filename = buildSpriteSheetFilename(sheetName, config.outputFormat);
      triggerDownload(encoded.blob, filename);
    } finally {
      setIsExporting(false);
    }
  }, [frames, layout, config, sheetName]);

  const downloadAtlasJson = React.useCallback(() => {
    if (frames.length === 0) return;
    const sheetFile = buildSpriteSheetFilename(sheetName, config.outputFormat);
    const json = generateSpriteAtlasJson(layout, sheetFile);
    triggerDownload(
      new Blob([json], { type: "application/json" }),
      `${sheetName.trim() || "sprite-sheet"}.json`
    );
  }, [frames.length, layout, sheetName, config.outputFormat]);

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
      const encoded = await exportSpriteSheetImage(frames, layout, config);
      const cleanStem = sheetName.trim() || "sprite-sheet";
      const sheetFile = buildSpriteSheetFilename(cleanStem, config.outputFormat);
      const atlasJson = generateSpriteAtlasJson(layout, sheetFile);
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
  }, [frames, layout, config, sheetName]);

  return {
    config,
    updateConfig,
    frames,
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
    markAutoSerialSorted,
    rejections,
    dismissRejection: (id: string) =>
      setRejections((prev) => prev.filter((r) => r.id !== id)),
    dismissAllRejections: () => setRejections([]),
    isExporting,
    downloadSheetImage,
    downloadAtlasJson,
    downloadCssMap,
    downloadBundleZip,
  };
}
