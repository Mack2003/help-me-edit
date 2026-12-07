"use client";

import * as React from "react";
import type { ValidationRejection } from "@/components/upload/ValidationErrorBanner";
import { AudioProcessingEngine } from "@/features/audio/services/audioEngine";
import type { AudioJobOptions, AudioPreset } from "@/features/audio/types";
import { createStreamingZip } from "@/lib/archive/zipExporter";
import {
  AUDIO_EDIT_PRESETS,
  DEFAULT_AUDIO_EDIT_CONFIG,
  hasActiveAudioEdits,
  type AudioEditPipelineConfig,
  type AudioFxPresetId,
} from "@/lib/audio/audioEffects";
import {
  assessAudioStreamCopy,
  probeVideoAudioTracks,
  type VideoAudioProbeResult,
} from "@/lib/audio/audioExtractor";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import { ObjectUrlRegistry } from "@/lib/utilities/urlRegistry";
import type { EngineError, MediaJob } from "@/types/media";
import {
  DEFAULT_VIDEO_AUDIO_EXTRACTION_OPTIONS,
  type VideoAudioExtractionOptions,
} from "../types";

export interface VideoAudioExtractorJob
  extends MediaJob<VideoAudioExtractionOptions> {
  probe?: VideoAudioProbeResult;
  waveformPeaks: number[];
}

const PRESET_MAP: Record<AudioPreset, Partial<VideoAudioExtractionOptions>> = {
  balanced: { bitrateKbps: 128 },
  compact: { bitrateKbps: 80 },
  "high-fidelity": { bitrateKbps: 256 },
  lossless: { requestedFormat: "flac", bitrateKbps: 320 },
};

function makeFallbackPeaks(): number[] {
  return Array.from({ length: 48 }, (_, i) => 0.2 + 0.5 * Math.abs(Math.sin(i * 0.42)));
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

export function useAudioExtractor() {
  const [options, setOptions] = React.useState<VideoAudioExtractionOptions>(
    DEFAULT_VIDEO_AUDIO_EXTRACTION_OPTIONS
  );
  const [jobs, setJobs] = React.useState<VideoAudioExtractorJob[]>([]);
  const [selectedJobId, setSelectedJobId] = React.useState<string | null>(null);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);
  const [isProbing, setIsProbing] = React.useState(false);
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

  const updateOptions = React.useCallback(
    (patch: Partial<VideoAudioExtractionOptions>) => {
      setOptions((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const applyPreset = React.useCallback((preset: AudioPreset) => {
    setOptions((prev) => ({
      ...prev,
      preset,
      ...PRESET_MAP[preset],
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
      edit: { ...DEFAULT_AUDIO_EDIT_CONFIG, ...found.patch },
    }));
  }, []);

  const updateEdit = React.useCallback((patch: Partial<AudioEditPipelineConfig>) => {
    setOptions((prev) => ({
      ...prev,
      fxPreset: "custom",
      edit: { ...prev.edit, ...patch },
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
      const staged: VideoAudioExtractorJob[] = [];
      const rejected: ValidationRejection[] = [];
      setIsProbing(true);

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

          const probe = await probeVideoAudioTracks(file);
          const previewUrl = registry.create(file);
          const primaryTrack = probe.tracks[0];

          staged.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            source: {
              ...validation.file,
              durationSec: probe.durationSec ?? primaryTrack?.durationSec ?? undefined,
              width: probe.width,
              height: probe.height,
            },
            workloadTier: "medium",
            options: { ...DEFAULT_VIDEO_AUDIO_EXTRACTION_OPTIONS },
            status: probe.hasAudio ? "queued" : "failed",
            progress: 0,
            statusMessage: probe.hasAudio
              ? `${probe.tracks.length} audio ${probe.tracks.length === 1 ? "track" : "tracks"} ready`
              : "No audio track detected in video",
            error: probe.hasAudio
              ? undefined
              : {
                  code: "UNSUPPORTED_FORMAT",
                  message: "This video file does not contain any audio stream to extract.",
                  recoverable: true,
                  suggestion: "Upload a video file that contains an audio track (e.g., MP4/WebM with AAC or Opus audio).",
                },
            previewUrl,
            createdAt: Date.now(),
            probe,
            waveformPeaks: makeFallbackPeaks(),
          });
        }

        if (staged.length > 0) {
          setJobs((prev) => [...prev, ...staged]);
          setSelectedJobId((prev) => prev ?? staged[0]?.id ?? null);
        }
        if (rejected.length > 0) {
          setRejections((prev) => [...prev, ...rejected]);
        }
      } finally {
        setIsProbing(false);
      }
    },
    [getRegistry]
  );

  const runJob = React.useCallback(
    async (job: VideoAudioExtractorJob, runOptions: VideoAudioExtractionOptions) => {
      if (!job.probe?.hasAudio) return;

      const engine = getEngine();
      const registry = getRegistry();

      const trackIdx = Math.max(
        0,
        Math.min(job.probe.tracks.length - 1, runOptions.selectedTrackIndex)
      );
      const track = job.probe.tracks[trackIdx];
      const editsActive = hasActiveAudioEdits(runOptions.edit);
      const copyInfo = assessAudioStreamCopy(
        track?.codec ?? null,
        runOptions.requestedFormat,
        editsActive || runOptions.trimEnabled
      );

      const audioOpts: AudioJobOptions = {
        targetFormat: copyInfo.resolvedFormat,
        preset: runOptions.preset,
        bitrateKbps: runOptions.bitrateKbps,
        sampleRate: runOptions.sampleRate,
        channels: runOptions.channels,
        trimEnabled: runOptions.trimEnabled,
        trimStartSec: runOptions.trimStartSec,
        trimEndSec: runOptions.trimEndSec,
        fxPreset: runOptions.fxPreset,
        edit: runOptions.edit,
      };

      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== job.id) return j;
          if (j.outputUrl) registry.revoke(j.outputUrl);
          return {
            ...j,
            options: runOptions,
            status: "queued",
            progress: 2,
            statusMessage: copyInfo.reason,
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
            inputSampleRate: track?.sampleRate ?? undefined,
            sourceTrackIndex: trackIdx,
            copyCodec: copyInfo.canCopy,
            options: audioOpts,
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
                  statusMessage: copyInfo.canCopy
                    ? "Extracted via lossless stream copy"
                    : "Completed",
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
                message: err instanceof Error ? err.message : "Audio extraction failed.",
                recoverable: true,
                suggestion: "Verify video contains an audio stream or choose a different target format.",
              };

        setJobs((prev) =>
          prev.map((j) =>
            j.id === job.id
              ? { ...j, status: "failed", statusMessage: "Failed", error: engineError }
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
        j.probe?.hasAudio &&
        (j.status === "queued" ||
          j.status === "completed" ||
          j.status === "failed" ||
          j.status === "cancelled")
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
          compress: j.result!.outputFormat === "wav",
        }))
      );
      triggerDownload(zipBlob, `extracted-audio-${completed.length}.zip`);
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
    isProbing,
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
