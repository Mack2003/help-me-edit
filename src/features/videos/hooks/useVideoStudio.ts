"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import type {
  VideoBgRemovalControls,
  VideoSceneAnalysis,
} from "@/features/videos/background-removal/types/videoBg";
import { analyzeVideoEligibility } from "@/features/videos/services/eligibilityAnalyzer";
import { VideoProcessingEngine } from "@/features/videos/services/videoEngine";
import {
  DEFAULT_VIDEO_OPTIONS,
  type VideoEligibilityReport,
  type VideoJobOptions,
} from "@/features/videos/types";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import type { EngineError, MediaJob } from "@/types/media";

export type VideoStudioJob = MediaJob<VideoJobOptions> & {
  eligibility?: VideoEligibilityReport;
  sceneAnalysis?: VideoSceneAnalysis;
  usedFallbackEngine?: "mediabunny-webcodecs" | "ffmpeg-wasm";
};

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

export function useVideoStudio() {
  const [options, setOptions] = React.useState<VideoJobOptions>(DEFAULT_VIDEO_OPTIONS);
  const [jobs, setJobs] = React.useState<VideoStudioJob[]>([]);
  const [selectedJobId, setSelectedJobId] = React.useState<string | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [isSceneAnalyzing, setIsSceneAnalyzing] = React.useState(false);
  const [isExportingZip, setIsExportingZip] = React.useState(false);
  const [preferWebGpu, setPreferWebGpu] = React.useState(false);

  const urlRegistryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const engineRef = React.useRef<VideoProcessingEngine | null>(null);

  const getRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!urlRegistryRef.current) {
      urlRegistryRef.current = new ObjectUrlRegistry();
    }
    return urlRegistryRef.current;
  }, []);

  const getEngine = React.useCallback((): VideoProcessingEngine => {
    if (!engineRef.current) {
      engineRef.current = new VideoProcessingEngine();
    }
    return engineRef.current;
  }, []);

  React.useEffect(() => {
    const registry = getRegistry();
    let active = true;
    probeCapabilities().then((caps) => {
      if (active) setPreferWebGpu(caps.webGpu);
    });
    return () => {
      active = false;
      engineRef.current?.dispose();
      engineRef.current = null;
      registry.revokeAll();
    };
  }, [getRegistry]);

  const runSceneAnalysisForJob = React.useCallback(
    async (jobId: string, file: File) => {
      setIsSceneAnalyzing(true);
      try {
        const analysis = await getEngine().analyzeScene(file);
        setJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, sceneAnalysis: analysis } : j))
        );
      } catch {
        // Scene analysis is advisory; worker pipeline still analyzes & protects foreground on run
      } finally {
        setIsSceneAnalyzing(false);
      }
    },
    [getEngine]
  );

  const updateOptions = React.useCallback(
    (patch: Partial<VideoJobOptions>) => {
      setOptions((prev) => ({ ...prev, ...patch }));
      if (patch.mode === "remove-bg") {
        const activeJob =
          jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;
        if (
          activeJob &&
          !activeJob.sceneAnalysis &&
          activeJob.eligibility?.status !== "blocked"
        ) {
          void runSceneAnalysisForJob(activeJob.id, activeJob.source.file);
        }
      }
    },
    [jobs, selectedJobId, runSceneAnalysisForJob]
  );

  const updateBgControls = React.useCallback((patch: Partial<VideoBgRemovalControls>) => {
    setOptions((prev) => ({
      ...prev,
      bgControls: { ...prev.bgControls, ...patch },
    }));
  }, []);

  const addFiles = React.useCallback(
    async (files: File[]) => {
      const registry = getRegistry();
      const staged: VideoStudioJob[] = [];
      const rejected: ValidationRejection[] = [];

      setIsAnalyzing(true);
      try {
        for (const file of files) {
          const validation = await validateMediaFile(file, ["video"]);
          if (!validation.ok) {
            rejected.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
              fileName: validation.fileName,
              error: validation.error,
            });
            continue;
          }

          const eligibility = await analyzeVideoEligibility(file);
          const previewUrl = registry.create(file);

          staged.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            source: {
              ...validation.file,
              width: eligibility.width || undefined,
              height: eligibility.height || undefined,
              durationSec: eligibility.durationSec || undefined,
            },
            workloadTier: "heavy",
            options: { ...DEFAULT_VIDEO_OPTIONS },
            status: "queued",
            progress: 0,
            previewUrl,
            createdAt: Date.now(),
            eligibility,
          });
        }
      } finally {
        setIsAnalyzing(false);
      }

      if (staged.length > 0) {
        setJobs((prev) => [...prev, ...staged]);
        setSelectedJobId((prev) => prev ?? staged[0]?.id ?? null);
        const firstEligible = staged.find((j) => j.eligibility?.status !== "blocked");
        if (firstEligible) {
          void runSceneAnalysisForJob(firstEligible.id, firstEligible.source.file);
        }
      }
      if (rejected.length > 0) {
        setRejections((prev) => [...prev, ...rejected]);
      }
    },
    [getRegistry, runSceneAnalysisForJob]
  );

  const runJob = React.useCallback(
    async (job: VideoStudioJob, runOptions: VideoJobOptions) => {
      const engine = getEngine();
      const registry = getRegistry();

      if (runOptions.mode === "remove-bg" && job.eligibility?.status === "blocked") {
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  status: "failed",
                  statusMessage: "Blocked by eligibility check",
                  error: {
                    code: "CODEC_UNAVAILABLE",
                    message:
                      job.eligibility?.reasons[0] ??
                      "Video is not eligible for browser background removal.",
                    recoverable: false,
                    suggestion:
                      job.eligibility?.recommendations[0] ??
                      "Convert to standard MP4 first or check browser WebCodecs/GPU support.",
                  },
                }
              : j
          )
        );
        return;
      }

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== job.id) return j;
          if (j.outputUrl) registry.revoke(j.outputUrl);
          return {
            ...j,
            options: runOptions,
            status: "queued",
            progress: 2,
            statusMessage: "Waiting in bounded video queue...",
            outputUrl: undefined,
            result: undefined,
            error: undefined,
            startedAt: Date.now(),
          };
        })
      );

      try {
        const res = await engine.enqueueJob(
          job.id,
          {
            file: job.source.file,
            sanitizedName: job.source.sanitizedName,
            eligibility: job.eligibility,
            detectedBg: job.sceneAnalysis?.background,
            bgControls: runOptions.bgControls,
            options: runOptions,
          },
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

        const outputUrl = registry.create(res.blob);
        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  status: "completed",
                  progress: 100,
                  statusMessage: "Completed",
                  outputUrl,
                  usedFallbackEngine: res.usedFallbackEngine,
                  completedAt: Date.now(),
                  result: {
                    blob: res.blob,
                    outputFormat: res.outputFormat,
                    outputName: res.outputName,
                    sizeBytes: res.blob.size,
                    width: res.width,
                    height: res.height,
                    durationSec: res.durationSec,
                  },
                }
              : j
          )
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
                message: err instanceof Error ? err.message : "Video processing failed.",
                recoverable: true,
                suggestion: "Try lowering resolution (720p) or switching target container.",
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
    [getEngine, getRegistry]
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
      await runJob(target, { ...options });
    },
    [jobs, options, runJob]
  );

  const cancelJob = React.useCallback((id: string) => {
    engineRef.current?.cancelJob(id);
  }, []);

  const cancelAll = React.useCallback(() => {
    engineRef.current?.cancelAll();
  }, []);

  const removeJob = React.useCallback(
    (id: string) => {
      const registry = getRegistry();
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
    },
    [getRegistry]
  );

  const clearAll = React.useCallback(() => {
    engineRef.current?.cancelAll();
    getRegistry().revokeAll();
    setJobs([]);
    setSelectedJobId(null);
  }, [getRegistry]);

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
          compress: false,
        }))
      );
      triggerDownload(zipBlob, `localmedia-videos-${completed.length}.zip`);
    } finally {
      setIsExportingZip(false);
    }
  }, [jobs]);

  return {
    options,
    updateOptions,
    updateBgControls,
    preferWebGpu,
    jobs,
    selectedJobId,
    setSelectedJobId,
    rejections,
    dismissRejection: (id: string) =>
      setRejections((prev) => prev.filter((r) => r.id !== id)),
    dismissAllRejections: () => setRejections([]),
    isAnalyzing,
    isSceneAnalyzing,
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
