"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import { AudioProcessingEngine } from "@/features/audio/services/audioEngine";
import { inspectAudioFile } from "@/features/audio/services/waveform";
import {
  DEFAULT_AUDIO_OPTIONS,
  type AudioJobOptions,
  type AudioPreset,
} from "@/features/audio/types";
import {
  AUDIO_EDIT_PRESETS,
  DEFAULT_AUDIO_EDIT_CONFIG,
  type AudioEditPipelineConfig,
  type AudioFxPresetId,
} from "@/lib/audio/audioEffects";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import type { EngineError, MediaJob } from "@/types/media";

export interface AudioStudioJobMeta {
  peaks: number[];
  sampleRate?: number;
  channels?: number;
}

export type AudioStudioJob = MediaJob<AudioJobOptions> & {
  meta?: AudioStudioJobMeta;
};

const AUDIO_PRESET_MAP: Record<AudioPreset, Partial<AudioJobOptions>> = {
  balanced: { bitrateKbps: 128 },
  compact: { bitrateKbps: 80 },
  "high-fidelity": { bitrateKbps: 256 },
  lossless: { targetFormat: "flac", bitrateKbps: 320 },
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

export function useAudioStudio() {
  const [options, setOptions] = React.useState<AudioJobOptions>(DEFAULT_AUDIO_OPTIONS);
  const [jobs, setJobs] = React.useState<AudioStudioJob[]>([]);
  const [selectedJobId, setSelectedJobId] = React.useState<string | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isExportingZip, setIsExportingZip] = React.useState(false);

  const urlRegistryRef = React.useRef<ObjectUrlRegistry | null>(null);
  const engineRef = React.useRef<AudioProcessingEngine | null>(null);

  const getRegistry = React.useCallback((): ObjectUrlRegistry => {
    if (!urlRegistryRef.current) {
      urlRegistryRef.current = new ObjectUrlRegistry();
    }
    return urlRegistryRef.current;
  }, []);

  const getEngine = React.useCallback((): AudioProcessingEngine => {
    if (!engineRef.current) {
      engineRef.current = new AudioProcessingEngine();
    }
    return engineRef.current;
  }, []);

  React.useEffect(() => {
    const registry = getRegistry();
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
      registry.revokeAll();
    };
  }, [getRegistry]);

  const updateOptions = React.useCallback((patch: Partial<AudioJobOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  }, []);

  const applyPreset = React.useCallback((preset: AudioPreset) => {
    setOptions((prev) => ({
      ...prev,
      preset,
      ...AUDIO_PRESET_MAP[preset],
    }));
  }, []);

  const applyFxPreset = React.useCallback((fxPreset: AudioFxPresetId) => {
    if (fxPreset === "custom") {
      setOptions((prev) => ({
        ...prev,
        fxPreset: "custom",
        edit: { ...DEFAULT_AUDIO_EDIT_CONFIG },
      }));
      return;
    }
    const found = AUDIO_EDIT_PRESETS.find((p) => p.id === fxPreset);
    if (!found) return;
    setOptions((prev) => ({
      ...prev,
      fxPreset,
      edit: {
        ...DEFAULT_AUDIO_EDIT_CONFIG,
        ...found.patch,
      },
    }));
  }, []);

  const updateEdit = React.useCallback((patch: Partial<AudioEditPipelineConfig>) => {
    setOptions((prev) => ({
      ...prev,
      fxPreset: "custom",
      edit: {
        ...(prev.edit ?? DEFAULT_AUDIO_EDIT_CONFIG),
        ...patch,
      },
    }));
  }, []);

  const resetEdits = React.useCallback(() => {
    setOptions((prev) => ({
      ...prev,
      fxPreset: "custom",
      edit: { ...DEFAULT_AUDIO_EDIT_CONFIG },
    }));
  }, []);

  const addFiles = React.useCallback(
    async (files: File[]) => {
      const registry = getRegistry();
      const staged: AudioStudioJob[] = [];
      const rejected: ValidationRejection[] = [];

      for (const file of files) {
        const validation = await validateMediaFile(file, ["audio"]);
        if (!validation.ok) {
          rejected.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            fileName: validation.fileName,
            error: validation.error,
          });
          continue;
        }

        const inspection = await inspectAudioFile(file);
        const previewUrl = registry.create(file);

        staged.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          source: {
            ...validation.file,
            durationSec: inspection.durationSec,
          },
          workloadTier: "medium",
          options: { ...DEFAULT_AUDIO_OPTIONS },
          status: "queued",
          progress: 0,
          previewUrl,
          createdAt: Date.now(),
          meta: {
            peaks: inspection.peaks,
            sampleRate: inspection.sampleRate,
            channels: inspection.channels,
          },
        });
      }

      if (staged.length > 0) {
        setJobs((prev) => [...prev, ...staged]);
        setSelectedJobId((prev) => prev ?? staged[0]?.id ?? null);
      }
      if (rejected.length > 0) {
        setRejections((prev) => [...prev, ...rejected]);
      }
    },
    [getRegistry]
  );

  const runJob = React.useCallback(
    async (job: AudioStudioJob, runOptions: AudioJobOptions) => {
      const engine = getEngine();
      const registry = getRegistry();

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== job.id) return j;
          if (j.outputUrl) registry.revoke(j.outputUrl);
          return {
            ...j,
            options: runOptions,
            status: "queued",
            progress: 2,
            statusMessage: "Waiting in bounded audio queue...",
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
            durationSec: job.source.durationSec,
            inputSampleRate: job.meta?.sampleRate,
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
                  completedAt: Date.now(),
                  result: {
                    blob: res.blob,
                    outputFormat: res.outputFormat,
                    outputName: res.outputName,
                    sizeBytes: res.blob.size,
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
                message: err instanceof Error ? err.message : "Audio processing failed.",
                recoverable: true,
                suggestion: "Verify file integrity or try another audio format.",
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
    const snapshot = jobs.filter((j) => !j.id.startsWith("merge-"));
    const runOptions = { ...options };
    const batchMode = runOptions.batchMode ?? "individual";

    if (batchMode !== "individual" && snapshot.length >= 2) {
      const engine = getEngine();
      const registry = getRegistry();
      const mergeJobId = `merge-${Date.now()}`;
      const stem = snapshot[0]!.source.sanitizedName.replace(/\.[^.]+$/, "") || "audio-master";
      const totalDuration =
        batchMode === "concat"
          ? snapshot.reduce((acc, j) => acc + (j.source.durationSec ?? 0), 0)
          : Math.max(...snapshot.map((j) => j.source.durationSec ?? 0));

      const masterJob: AudioStudioJob = {
        id: mergeJobId,
        source: {
          ...snapshot[0]!.source,
          sanitizedName: `${stem}-${batchMode === "concat" ? "joined" : "mixed"}`,
          durationSec: totalDuration > 0 ? totalDuration : undefined,
        },
        workloadTier: "heavy",
        options: runOptions,
        status: "processing",
        progress: 5,
        statusMessage:
          batchMode === "concat"
            ? `Joining ${snapshot.length} tracks...`
            : `Mixing ${snapshot.length} tracks...`,
        createdAt: Date.now(),
        meta: snapshot[0]!.meta,
      };

      setJobs((prev) => [...prev, masterJob]);
      setSelectedJobId(mergeJobId);

      try {
        const res = await engine.enqueueMergeJob(
          mergeJobId,
          {
            items: snapshot.map((j) => ({
              file: j.source.file,
              sanitizedName: j.source.sanitizedName,
              durationSec: j.source.durationSec,
            })),
            mergeMode: batchMode,
            outputStem: stem,
            options: runOptions,
          },
          {
            onProgress: (progress, message) => {
              setJobs((prev) =>
                prev.map((j) =>
                  j.id === mergeJobId
                    ? { ...j, progress, statusMessage: message ?? j.statusMessage }
                    : j
                )
              );
            },
          }
        );
        const outputUrl = registry.create(res.blob);
        setJobs((prev) =>
          prev.map((j) =>
            j.id === mergeJobId
              ? {
                  ...j,
                  status: "completed",
                  progress: 100,
                  statusMessage: "Completed",
                  outputUrl,
                  completedAt: Date.now(),
                  result: {
                    blob: res.blob,
                    outputFormat: res.outputFormat,
                    outputName: res.outputName,
                    sizeBytes: res.blob.size,
                    durationSec: res.durationSec,
                  },
                }
              : j
          )
        );
      } catch (err) {
        const engineError: EngineError =
          typeof err === "object" && err !== null && "code" in err && "message" in err
            ? (err as EngineError)
            : {
                code: "UNKNOWN_ERROR",
                message: err instanceof Error ? err.message : "Audio merge failed.",
                recoverable: true,
              };
        setJobs((prev) =>
          prev.map((j) =>
            j.id === mergeJobId
              ? { ...j, status: "failed", statusMessage: "Failed", error: engineError }
              : j
          )
        );
      }
      return;
    }

    const targets = snapshot.filter(
      (j) =>
        j.status === "queued" ||
        j.status === "completed" ||
        j.status === "failed" ||
        j.status === "cancelled"
    );
    await Promise.all(targets.map((job) => runJob(job, runOptions)));
  }, [jobs, options, runJob, getEngine, getRegistry]);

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
          compress: j.result!.outputFormat === "wav",
        }))
      );
      triggerDownload(zipBlob, `localmedia-audio-${completed.length}.zip`);
    } finally {
      setIsExportingZip(false);
    }
  }, [jobs]);

  return {
    options,
    updateOptions,
    applyPreset,
    applyFxPreset,
    updateEdit,
    resetEdits,
    jobs,
    selectedJobId,
    setSelectedJobId,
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
