"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import { BatchEngineRegistry } from "@/features/batch-processing/services/engineRegistry";
import {
  DEFAULT_BATCH_PROFILE,
  type BatchProfileConfig,
  type BatchStudioJob,
} from "@/features/batch-processing/types";
import { analyzeVideoEligibility } from "@/features/videos/services/eligibilityAnalyzer";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import type { EngineError, MediaJob, MediaKind } from "@/types/media";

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

export function useBatchStudio() {
  const [profile, setProfile] = React.useState<BatchProfileConfig>(DEFAULT_BATCH_PROFILE);
  const [jobs, setJobs] = React.useState<BatchStudioJob[]>([]);
  const [filterKind, setFilterKind] = React.useState<MediaKind | "all">("all");
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isExportingZip, setIsExportingZip] = React.useState(false);

  const urlRegistryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const registryRef = React.useRef<BatchEngineRegistry | null>(null);
  const preferWebGpuRef = React.useRef(false);

  const getUrlRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!urlRegistryRef.current) {
      urlRegistryRef.current = new ObjectUrlRegistry();
    }
    return urlRegistryRef.current;
  }, []);

  const getEngineRegistry = React.useCallback((): BatchEngineRegistry => {
    if (!registryRef.current) {
      const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
      registryRef.current = new BatchEngineRegistry(cores);
    }
    return registryRef.current;
  }, []);

  React.useEffect(() => {
    const urls = getUrlRegistry();
    let active = true;

    probeCapabilities().then((caps) => {
      if (!active) return;
      preferWebGpuRef.current = caps.webGpu;
      registryRef.current = new BatchEngineRegistry(caps.hardwareConcurrency);
    });

    return () => {
      active = false;
      registryRef.current?.dispose();
      registryRef.current = null;
      urls.revokeAll();
    };
  }, [getUrlRegistry]);

  const updateImageProfile = React.useCallback(
    (patch: Partial<BatchProfileConfig["image"]>) => {
      setProfile((prev) => ({ ...prev, image: { ...prev.image, ...patch } }));
    },
    []
  );

  const updateAudioProfile = React.useCallback(
    (patch: Partial<BatchProfileConfig["audio"]>) => {
      setProfile((prev) => ({ ...prev, audio: { ...prev.audio, ...patch } }));
    },
    []
  );

  const updateVideoProfile = React.useCallback(
    (patch: Partial<BatchProfileConfig["video"]>) => {
      setProfile((prev) => ({ ...prev, video: { ...prev.video, ...patch } }));
    },
    []
  );

  const addFiles = React.useCallback(async (files: File[]) => {
    const staged: BatchStudioJob[] = [];
    const rejected: ValidationRejection[] = [];

    for (const file of files) {
      const validation = await validateMediaFile(file, ["image", "audio", "video"]);
      if (!validation.ok) {
        rejected.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          fileName: validation.fileName,
          error: validation.error,
        });
        continue;
      }

      const info = validation.file;
      let videoEligibility = undefined;
      if (info.kind === "video") {
        videoEligibility = await analyzeVideoEligibility(file);
        info.width = videoEligibility.width || undefined;
        info.height = videoEligibility.height || undefined;
        info.durationSec = videoEligibility.durationSec || undefined;
      }

      staged.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        source: info,
        workloadTier:
          info.kind === "video" ? "heavy" : info.kind === "audio" ? "medium" : "light",
        options: DEFAULT_BATCH_PROFILE,
        status: "queued",
        progress: 0,
        createdAt: Date.now(),
        videoEligibility,
      });
    }

    if (staged.length > 0) {
      setJobs((prev) => [...prev, ...staged]);
    }
    if (rejected.length > 0) {
      setRejections((prev) => [...prev, ...rejected]);
    }
  }, []);

  const runJob = React.useCallback(
    async (job: BatchStudioJob, runProfile: BatchProfileConfig) => {
      const engine = getEngineRegistry();
      const urls = getUrlRegistry();

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== job.id) return j;
          if (j.outputUrl) urls.revoke(j.outputUrl);
          return {
            ...j,
            options: runProfile,
            status: "queued",
            progress: 2,
            statusMessage: `Queued (${j.source.kind})...`,
            outputUrl: undefined,
            result: undefined,
            error: undefined,
            startedAt: Date.now(),
          };
        })
      );

      try {
        const result = await engine.runJob(
          job.id,
          job.source,
          runProfile,
          preferWebGpuRef.current,
          job.videoEligibility,
          {
            onStage: (stage, message) => {
              setJobs((prev) =>
                prev.map((j) =>
                  j.id === job.id
                    ? {
                        ...j,
                        status: stage === "loading-engine" ? "loading-engine" : "processing",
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
                    ? {
                        ...j,
                        status: j.status === "queued" ? "processing" : j.status,
                        progress,
                        statusMessage: message ?? j.statusMessage,
                      }
                    : j
                )
              );
            },
          }
        );

        const outputUrl = urls.create(result.blob);
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  status: "completed",
                  progress: 100,
                  statusMessage: "Completed",
                  outputUrl,
                  completedAt: Date.now(),
                  result,
                }
              : j
          )
        );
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
                message: err instanceof Error ? err.message : "Batch item failed.",
                recoverable: true,
                suggestion: "Retry this item or adjust its domain output format.",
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
    [getEngineRegistry, getUrlRegistry]
  );

  const processAllPending = React.useCallback(async () => {
    const snapshot = [...jobs];
    const runProfile = {
      image: { ...profile.image },
      audio: { ...profile.audio },
      video: { ...profile.video },
    };
    const targets = snapshot.filter(
      (j) =>
        j.status === "queued" ||
        j.status === "completed" ||
        j.status === "failed" ||
        j.status === "cancelled"
    );
    await Promise.all(targets.map((job) => runJob(job, runProfile)));
  }, [jobs, profile, runJob]);

  const retryJob = React.useCallback(
    async (id: string) => {
      const target = jobs.find((j) => j.id === id);
      if (!target) return;
      await runJob(target, profile);
    },
    [jobs, profile, runJob]
  );

  const cancelJob = React.useCallback(
    (id: string) => {
      const target = jobs.find((j) => j.id === id);
      registryRef.current?.cancelJob(id, target?.source.kind);
    },
    [jobs]
  );

  const cancelAll = React.useCallback(() => {
    registryRef.current?.cancelAll();
  }, []);

  const removeJob = React.useCallback(
    (id: string) => {
      const urls = getUrlRegistry();
      setJobs((prev) => {
        const target = prev.find((j) => j.id === id);
        if (target) {
          urls.revoke(target.previewUrl);
          urls.revoke(target.outputUrl);
        }
        return prev.filter((j) => j.id !== id);
      });
    },
    [getUrlRegistry]
  );

  const clearAll = React.useCallback(() => {
    registryRef.current?.cancelAll();
    getUrlRegistry().revokeAll();
    setJobs([]);
  }, [getUrlRegistry]);

  const downloadSingle = React.useCallback((job: MediaJob<unknown>) => {
    if (!job.result) return;
    triggerDownload(job.result.blob, job.result.outputName);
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
          compress: j.result!.outputFormat === "wav",
        }))
      );
      triggerDownload(zipBlob, `localmedia-batch-${completed.length}.zip`);
    } finally {
      setIsExportingZip(false);
    }
  }, [jobs]);

  const visibleJobs = React.useMemo(
    () =>
      filterKind === "all"
        ? jobs
        : jobs.filter((j) => j.source.kind === filterKind),
    [filterKind, jobs]
  );

  return {
    profile,
    updateImageProfile,
    updateAudioProfile,
    updateVideoProfile,
    jobs,
    visibleJobs,
    filterKind,
    setFilterKind,
    rejections,
    dismissRejection: (id: string) =>
      setRejections((prev) => prev.filter((r) => r.id !== id)),
    dismissAllRejections: () => setRejections([]),
    isExportingZip,
    addFiles,
    processAllPending,
    retryJob,
    cancelJob,
    cancelAll,
    removeJob,
    clearAll,
    downloadSingle,
    downloadZip,
  };
}
