"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import { ImageProcessingEngine } from "@/features/images/services/imageEngine";
import {
  DEFAULT_IMAGE_OPTIONS,
  type ImageJobOptions,
  type ImagePreset,
} from "@/features/images/types";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import type { EngineError, ImageFormat, MediaJob } from "@/types/media";

export type ImageStudioJob = MediaJob<ImageJobOptions>;

const PRESET_MAP: Record<ImagePreset, Partial<ImageJobOptions>> = {
  balanced: { quality: 82, lossless: false },
  smallest: { quality: 62, lossless: false },
  "high-quality": { quality: 92, lossless: false },
  lossless: { quality: 100, lossless: true },
};

function triggerBrowserDownload(blob: Blob, filename: string): void {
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

export function useImageStudio() {
  const [options, setOptions] = React.useState<ImageJobOptions>(DEFAULT_IMAGE_OPTIONS);
  const [jobs, setJobs] = React.useState<ImageStudioJob[]>([]);
  const [selectedJobId, setSelectedJobId] = React.useState<string | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isExportingZip, setIsExportingZip] = React.useState(false);
  const [refiningJobId, setRefiningJobId] = React.useState<string | null>(null);

  const urlRegistryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const engineRef = React.useRef<ImageProcessingEngine | null>(null);
  const preferWebGpuRef = React.useRef(false);
  const maskStoreRef = React.useRef<
    Map<string, { mask: Uint8Array; width: number; height: number }>
  >(new Map());

  const getRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!urlRegistryRef.current) {
      urlRegistryRef.current = new ObjectUrlRegistry();
    }
    return urlRegistryRef.current;
  }, []);

  React.useEffect(() => {
    const registry = getRegistry();
    let active = true;

    probeCapabilities().then((profile) => {
      if (!active) return;
      preferWebGpuRef.current = profile.webGpu;
      engineRef.current = new ImageProcessingEngine(profile.hardwareConcurrency);
    });

    return () => {
      active = false;
      engineRef.current?.dispose();
      engineRef.current = null;
      registry.revokeAll();
    };
  }, [getRegistry]);

  const getEngine = React.useCallback((): ImageProcessingEngine => {
    if (!engineRef.current) {
      const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
      engineRef.current = new ImageProcessingEngine(cores);
    }
    return engineRef.current;
  }, []);

  const updateOptions = React.useCallback((patch: Partial<ImageJobOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const applyPreset = React.useCallback((preset: ImagePreset) => {
    setOptions((prev) => ({
      ...prev,
      preset,
      ...PRESET_MAP[preset],
    }));
  }, []);

  const addFiles = React.useCallback(async (files: File[]) => {
    const registry = urlRegistryRef.current!;
    const staged: ImageStudioJob[] = [];
    const rejected: ValidationRejection[] = [];

    for (const file of files) {
      const validation = await validateMediaFile(file, ["image"]);
      if (!validation.ok) {
        rejected.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          fileName: validation.fileName,
          error: validation.error,
        });
        continue;
      }

      const previewUrl = registry.create(file);
      staged.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        source: validation.file,
        workloadTier: "light",
        options: { ...DEFAULT_IMAGE_OPTIONS },
        status: "queued",
        progress: 0,
        previewUrl,
        createdAt: Date.now(),
      });
    }

    if (staged.length > 0) {
      setJobs((prev) => [...prev, ...staged]);
      setSelectedJobId((prev) => prev ?? staged[0]?.id ?? null);
    }
    if (rejected.length > 0) {
      setRejections((prev) => [...prev, ...rejected]);
    }
  }, []);

  const loadSample = React.useCallback(
    async (sampleUrl: string, sampleName: string) => {
      const response = await fetch(sampleUrl);
      if (!response.ok) {
        setRejections((prev) => [
          ...prev,
          {
            id: `${Date.now()}`,
            fileName: sampleName,
            error: {
              code: "UNKNOWN_ERROR",
              message: `Could not load sample image "${sampleName}".`,
              recoverable: true,
            },
          },
        ]);
        return;
      }
      const blob = await response.blob();
      const file = new File([blob], sampleName, { type: blob.type || "image/webp" });
      await addFiles([file]);
    },
    [addFiles]
  );

  const runJob = React.useCallback(
    async (
      job: ImageStudioJob,
      runOptions: ImageJobOptions,
      overrideSource?: { file: File; sourceFormat: ImageFormat }
    ) => {
      const engine = getEngine();
      const registry = urlRegistryRef.current!;
      const isIncrementalRefine = Boolean(overrideSource);

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== job.id) return j;
          if (!isIncrementalRefine && j.outputUrl) registry.revoke(j.outputUrl);
          return {
            ...j,
            options: runOptions,
            workloadTier: runOptions.mode === "remove-bg" ? "heavy" : "light",
            status: isIncrementalRefine
              ? j.status
              : runOptions.mode === "remove-bg"
                ? "loading-engine"
                : "processing",
            progress: isIncrementalRefine ? 15 : 2,
            statusMessage: isIncrementalRefine
              ? "Refining from output result..."
              : runOptions.mode === "remove-bg"
                ? "Preparing AI model..."
                : "Queued in worker...",
            ...(isIncrementalRefine ? {} : { outputUrl: undefined, result: undefined }),
            error: undefined,
            startedAt: Date.now(),
          };
        })
      );

      try {
        const res = await engine.enqueueJob(
          job.id,
          {
            file: overrideSource?.file ?? job.source.file,
            sourceFormat: overrideSource?.sourceFormat ?? (job.source.detectedFormat as ImageFormat),
            sanitizedName: job.source.sanitizedName,
            options: runOptions,
            preferWebGpu: preferWebGpuRef.current,
          },
          {
            onStage: (stage, message) => {
              setJobs((prev) =>
                prev.map((j) =>
                  j.id === job.id
                    ? {
                        ...j,
                        status: isIncrementalRefine
                          ? j.status
                          : stage === "loading-engine"
                            ? "loading-engine"
                            : "processing",
                        stage,
                        statusMessage: message,
                      }
                    : j
                )
              );
            },
            onProgress: (progress, message) => {
              setJobs((prev) =>
                prev.map((j) =>
                  j.id === job.id
                    ? { ...j, progress, statusMessage: message ?? j.statusMessage }
                    : j
                )
              );
            },
          }
        );

        const outBlob = new Blob([res.buffer], { type: res.outputMime });
        const outputUrl = registry.create(outBlob);

        if (res.alphaMaskBuffer && res.maskWidth && res.maskHeight) {
          maskStoreRef.current.set(job.id, {
            mask: new Uint8Array(res.alphaMaskBuffer),
            width: res.maskWidth,
            height: res.maskHeight,
          });
        } else if (!isIncrementalRefine) {
          maskStoreRef.current.delete(job.id);
        }

        const nextBackdropHint =
          res.diagnostics?.dominantBorderRgb && res.diagnostics.backdropType
            ? {
                backdropType: res.diagnostics.backdropType as NonNullable<
                  ImageJobOptions["backdropHint"]
                >["backdropType"],
                dominantBorderRgb: res.diagnostics.dominantBorderRgb,
              }
            : runOptions.backdropHint;

        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== job.id) return j;
            if (isIncrementalRefine && j.outputUrl) registry.revoke(j.outputUrl);
            return {
              ...j,
              options: {
                ...runOptions,
                ...(nextBackdropHint ? { backdropHint: nextBackdropHint } : {}),
              },
              status: "completed",
              progress: 100,
              statusMessage: isIncrementalRefine ? "Refined" : "Completed",
              outputUrl,
              completedAt: Date.now(),
              result: {
                blob: outBlob,
                outputFormat: res.outputFormat,
                outputName: res.outputName,
                sizeBytes: outBlob.size,
                width: res.width,
                height: res.height,
              },
            };
          })
        );
        setSelectedJobId(job.id);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setJobs((prev) =>
            prev.map((j) =>
              j.id === job.id
                ? { ...j, status: "cancelled", statusMessage: "Cancelled" }
                : j
            )
          );
          return;
        }

        const engineError: EngineError =
          typeof err === "object" && err !== null && "code" in err && "message" in err
            ? (err as EngineError)
            : {
                code: "UNKNOWN_ERROR",
                message: err instanceof Error ? err.message : "Image processing failed.",
                recoverable: true,
                suggestion: "Try another format or lower output dimensions.",
              };

        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  status: "failed",
                  statusMessage: "Failed",
                  error: engineError,
                }
              : j
          )
        );
      }
    },
    [getEngine]
  );

  const processAllPending = React.useCallback(async () => {
    const snapshot = [...jobs];
    const runOptions = { ...options };
    const targets = snapshot.filter(
      (j) =>
        j.status === "queued" ||
        j.status === "completed" ||
        j.status === "failed" ||
        j.status === "cancelled"
    );
    await Promise.all(targets.map((job) => runJob(job, runOptions)));
  }, [jobs, options, runJob]);

  const retryJob = React.useCallback(
    async (id: string) => {
      const target = jobs.find((j) => j.id === id);
      if (!target) return;
      const baseOptions: ImageJobOptions =
        target.status === "completed"
          ? {
              ...options,
              ...target.options,
              refineMode: false,
              refinePass: 0,
            }
          : { ...options, refineMode: false, refinePass: 0 };
      setRefiningJobId(id);
      try {
        await runJob(target, baseOptions);
      } finally {
        setRefiningJobId((cur) => (cur === id ? null : cur));
      }
    },
    [jobs, options, runJob]
  );

  const applyRefinedResult = React.useCallback(
    (jobId: string, refinedBlob: Blob, alphaMask: Uint8Array) => {
      const registry = urlRegistryRef.current!;
      const newUrl = registry.create(refinedBlob);

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== jobId || !j.result) return j;
          if (j.outputUrl) registry.revoke(j.outputUrl);
          if (j.result.width && j.result.height) {
            maskStoreRef.current.set(jobId, {
              mask: new Uint8Array(alphaMask),
              width: j.result.width,
              height: j.result.height,
            });
          }
          return {
            ...j,
            options: {
              ...j.options,
              mode: "remove-bg",
              refineMode: true,
              refinePass: (j.options.refinePass ?? 0) + 1,
            },
            status: "completed",
            progress: 100,
            statusMessage: "Refined",
            outputUrl: newUrl,
            completedAt: Date.now(),
            result: {
              ...j.result,
              blob: refinedBlob,
              sizeBytes: refinedBlob.size,
            },
          };
        })
      );
      setSelectedJobId(jobId);
    },
    []
  );

  const cancelJob = React.useCallback((id: string) => {
    engineRef.current?.cancelJob(id);
  }, []);

  const cancelAll = React.useCallback(() => {
    engineRef.current?.cancelAll();
  }, []);

  const removeJob = React.useCallback((id: string) => {
    const registry = urlRegistryRef.current!;
    maskStoreRef.current.delete(id);
    setJobs((prev) => {
      const target = prev.find((j) => j.id === id);
      if (target) {
        registry.revoke(target.previewUrl);
        registry.revoke(target.outputUrl);
      }
      const next = prev.filter((j) => j.id !== id);
      setSelectedJobId((cur) => (cur === id ? next[0]?.id ?? null : cur));
      return next;
    });
  }, []);

  const clearAll = React.useCallback(() => {
    engineRef.current?.cancelAll();
    urlRegistryRef.current?.revokeAll();
    maskStoreRef.current.clear();
    setJobs([]);
    setSelectedJobId(null);
  }, []);

  const getMaskForJob = React.useCallback((jobId: string) => {
    return maskStoreRef.current.get(jobId) ?? null;
  }, []);

  const applyManualMask = React.useCallback(
    async (jobId: string, editedMask: Uint8Array) => {
      const job = jobs.find((j) => j.id === jobId);
      const stored = maskStoreRef.current.get(jobId);
      if (!job || !job.previewUrl || !stored) return;

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not decode original image for mask update."));
        el.src = job.previewUrl!;
      });

      const canvas = document.createElement("canvas");
      canvas.width = stored.width;
      canvas.height = stored.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(img, 0, 0, stored.width, stored.height);
      const imageData = ctx.getImageData(0, 0, stored.width, stored.height);
      const pixels = imageData.data;
      const count = stored.width * stored.height;

      for (let i = 0, p = 0; i < count; i++, p += 4) {
        const a = editedMask[i] ?? 0;
        if (job.options.backgroundFill === "solid") {
          const cleanHex = job.options.backgroundColor.replace("#", "").trim();
          const bgR = /^[0-9a-fA-F]{6}$/.test(cleanHex) ? parseInt(cleanHex.slice(0, 2), 16) : 255;
          const bgG = /^[0-9a-fA-F]{6}$/.test(cleanHex) ? parseInt(cleanHex.slice(2, 4), 16) : 255;
          const bgB = /^[0-9a-fA-F]{6}$/.test(cleanHex) ? parseInt(cleanHex.slice(4, 6), 16) : 255;
          const alpha = a / 255;
          pixels[p] = Math.round((pixels[p] ?? 0) * alpha + bgR * (1 - alpha));
          pixels[p + 1] = Math.round((pixels[p + 1] ?? 0) * alpha + bgG * (1 - alpha));
          pixels[p + 2] = Math.round((pixels[p + 2] ?? 0) * alpha + bgB * (1 - alpha));
          pixels[p + 3] = 255;
        } else {
          pixels[p + 3] = a;
        }
      }
      ctx.putImageData(imageData, 0, 0);

      const targetMime =
        job.result?.outputFormat === "png"
          ? "image/png"
          : job.result?.outputFormat === "jpeg"
            ? "image/jpeg"
            : "image/webp";

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Canvas encoding failed."))),
          targetMime,
          job.options.lossless ? 1 : job.options.quality / 100
        );
      });

      const registry = urlRegistryRef.current!;
      const newUrl = registry.create(blob);
      maskStoreRef.current.set(jobId, {
        mask: new Uint8Array(editedMask),
        width: stored.width,
        height: stored.height,
      });

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== jobId || !j.result) return j;
          if (j.outputUrl) registry.revoke(j.outputUrl);
          return {
            ...j,
            outputUrl: newUrl,
            result: {
              ...j.result,
              blob,
              sizeBytes: blob.size,
            },
          };
        })
      );
    },
    [jobs]
  );

  const downloadSingle = React.useCallback((job: MediaJob<unknown>) => {
    if (!job.result) return;
    triggerBrowserDownload(job.result.blob, job.result.outputName);
  }, []);

  const downloadZip = React.useCallback(async () => {
    const completed = jobs.filter((j) => j.status === "completed" && j.result);
    if (completed.length === 0) return;

    setIsExportingZip(true);
    try {
      const zipBlob = await createStreamingZip(
        completed.map((j) => ({
          filename: j.result!.outputName,
          blob: j.result!.blob,
          compress: false,
        }))
      );
      triggerBrowserDownload(zipBlob, `localmedia-images-${completed.length}.zip`);
    } finally {
      setIsExportingZip(false);
    }
  }, [jobs]);

  return {
    options,
    updateOptions,
    applyPreset,
    jobs,
    selectedJobId,
    setSelectedJobId,
    rejections,
    dismissRejection: (id: string) =>
      setRejections((prev) => prev.filter((r) => r.id !== id)),
    dismissAllRejections: () => setRejections([]),
    isExportingZip,
    addFiles,
    loadSample,
    processAllPending,
    retryJob,
    applyRefinedResult,
    refiningJobId,
    cancelJob,
    cancelAll,
    removeJob,
    clearAll,
    getMaskForJob,
    applyManualMask,
    downloadSingle,
    downloadZip,
  };
}
