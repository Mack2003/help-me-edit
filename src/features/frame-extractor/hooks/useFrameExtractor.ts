"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import { computeFrameGeometry, type FrameTransformConfig } from "@/lib/media/frameTransform";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import {
  computeExtractionTimestamps,
  extractFramesFromVideo,
  probeVideoForExtraction,
} from "../services/frameExtractorEngine";
import {
  DEFAULT_FRAME_EXTRACTION_OPTIONS,
  type ExtractedFrameItem,
  type FrameExtractionOptions,
  type FrameExtractionStatus,
  type VideoSourceMetadata,
} from "../types";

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

export function useFrameExtractor() {
  const [options, setOptions] = React.useState<FrameExtractionOptions>(
    DEFAULT_FRAME_EXTRACTION_OPTIONS
  );
  const [videoMeta, setVideoMeta] = React.useState<VideoSourceMetadata | null>(null);
  const [frames, setFrames] = React.useState<ExtractedFrameItem[]>([]);
  const [status, setStatus] = React.useState<FrameExtractionStatus>("idle");
  const [progress, setProgress] = React.useState<number>(0);
  const [statusMessage, setStatusMessage] = React.useState<string>("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isExportingZip, setIsExportingZip] = React.useState<boolean>(false);

  const urlRegistryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);

  const getRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!urlRegistryRef.current) {
      urlRegistryRef.current = new ObjectUrlRegistry();
    }
    return urlRegistryRef.current;
  }, []);

  React.useEffect(() => {
    const registry = getRegistry();
    return () => {
      abortControllerRef.current?.abort();
      registry.revokeAll();
    };
  }, [getRegistry]);

  const updateOptions = React.useCallback((patch: Partial<FrameExtractionOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateTransform = React.useCallback((patch: Partial<FrameTransformConfig>) => {
    setOptions((prev) => ({
      ...prev,
      transform: { ...prev.transform, ...patch },
    }));
  }, []);

  const clearFrames = React.useCallback(() => {
    const registry = getRegistry();
    setFrames((prev) => {
      for (const f of prev) registry.revoke(f.objectUrl);
      return [];
    });
    setProgress(0);
    setStatus(videoMeta ? "idle" : "idle");
    setStatusMessage("");
  }, [getRegistry, videoMeta]);

  const loadVideoFile = React.useCallback(
    async (files: File[]) => {
      const file = files[0];
      if (!file) return;

      abortControllerRef.current?.abort();
      const validation = await validateMediaFile(file, ["video"]);
      if (!validation.ok) {
        setRejections((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            fileName: validation.fileName,
            error: validation.error,
          },
        ]);
        return;
      }

      const registry = getRegistry();
      registry.revokeAll();
      setFrames([]);
      setStatus("probing");
      setProgress(0);
      setErrorMessage(null);
      setStatusMessage("Inspecting video container & frame rate...");

      try {
        const previewUrl = registry.create(file);
        const meta = await probeVideoForExtraction(
          file,
          validation.file.sanitizedName,
          previewUrl
        );
        setVideoMeta(meta);
        setOptions((prev) => ({
          ...prev,
          startSec: 0,
          endSec: Number(meta.durationSec.toFixed(2)),
          currentTimestampSec: 0,
        }));
        setStatus("idle");
        setStatusMessage("");
      } catch (err) {
        setStatus("failed");
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to inspect uploaded video."
        );
      }
    },
    [getRegistry]
  );

  const runExtraction = React.useCallback(
    async (overrideMode?: FrameExtractionOptions["cadenceMode"]) => {
      if (!videoMeta) return;
      abortControllerRef.current?.abort();

      const ac = new AbortController();
      abortControllerRef.current = ac;

      const registry = getRegistry();
      setFrames((prev) => {
        for (const f of prev) registry.revoke(f.objectUrl);
        return [];
      });

      const runOpts: FrameExtractionOptions = overrideMode
        ? { ...options, cadenceMode: overrideMode }
        : options;

      setStatus("extracting");
      setProgress(2);
      setErrorMessage(null);
      setStatusMessage("Starting on-device frame extraction...");

      try {
        await extractFramesFromVideo(videoMeta, runOpts, ac.signal, {
          onProgress: (_done, _total, pct, msg) => {
            setProgress(pct);
            setStatusMessage(msg);
          },
          onFrameReady: (raw) => {
            const url = registry.create(raw.blob);
            const item: ExtractedFrameItem = {
              id: `${raw.index}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              index: raw.index,
              timestampSec: raw.timestampSec,
              filename: raw.filename,
              blob: raw.blob,
              objectUrl: url,
              width: raw.width,
              height: raw.height,
              sizeBytes: raw.sizeBytes,
              format: raw.format,
            };
            setFrames((prev) => [...prev, item]);
          },
        });
        setStatus("completed");
        setProgress(100);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setStatus("cancelled");
          setStatusMessage("Extraction cancelled");
          return;
        }
        setStatus("failed");
        setErrorMessage(
          err instanceof Error ? err.message : "Unexpected error during frame extraction."
        );
      } finally {
        if (abortControllerRef.current === ac) {
          abortControllerRef.current = null;
        }
      }
    },
    [videoMeta, options, getRegistry]
  );

  const cancelExtraction = React.useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const removeFrame = React.useCallback(
    (frameId: string) => {
      const registry = getRegistry();
      setFrames((prev) => {
        const target = prev.find((f) => f.id === frameId);
        if (target) registry.revoke(target.objectUrl);
        return prev.filter((f) => f.id !== frameId);
      });
    },
    [getRegistry]
  );

  const downloadSingleFrame = React.useCallback((item: ExtractedFrameItem) => {
    triggerDownload(item.blob, item.filename);
  }, []);

  const downloadAllZip = React.useCallback(async () => {
    if (frames.length === 0) return;
    setIsExportingZip(true);
    try {
      const zipBlob = await createStreamingZip(
        frames.map((f) => ({
          filename: f.filename,
          blob: f.blob,
          compress: false, // WebP/JPEG/PNG/AVIF already compressed
        }))
      );
      const base =
        videoMeta?.sanitizedName.replace(/\.[^.]+$/, "") || "extracted-frames";
      triggerDownload(zipBlob, `${base}-frames-${frames.length}.zip`);
    } finally {
      setIsExportingZip(false);
    }
  }, [frames, videoMeta]);

  const resetWorkspace = React.useCallback(() => {
    abortControllerRef.current?.abort();
    getRegistry().revokeAll();
    setVideoMeta(null);
    setFrames([]);
    setStatus("idle");
    setProgress(0);
    setStatusMessage("");
    setErrorMessage(null);
  }, [getRegistry]);

  const estimatedTimestamps = videoMeta
    ? computeExtractionTimestamps(videoMeta.durationSec, options)
    : [];

  const targetGeometry = videoMeta
    ? computeFrameGeometry(videoMeta.width, videoMeta.height, options.transform)
    : null;

  return {
    options,
    updateOptions,
    updateTransform,
    videoMeta,
    frames,
    status,
    progress,
    statusMessage,
    errorMessage,
    rejections,
    dismissRejection: (id: string) =>
      setRejections((prev) => prev.filter((r) => r.id !== id)),
    dismissAllRejections: () => setRejections([]),
    isExportingZip,
    estimatedFrameCount: estimatedTimestamps.length,
    targetGeometry,
    loadVideoFile,
    runExtraction,
    cancelExtraction,
    removeFrame,
    clearFrames,
    resetWorkspace,
    downloadSingleFrame,
    downloadAllZip,
  };
}
