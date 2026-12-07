/// <reference lib="webworker" />

import type { VideoProcessPayload } from "@/features/videos/types";
import type { WorkerCommand, WorkerEvent } from "@/types/media";
import type {
  VideoBackgroundDetection,
  VideoBgRemovalControls,
} from "../types/videoBg";
import { analyzeVideoScene } from "../engine/videoAnalyzer";
import { reconstructBackgroundRemovedVideo } from "../engine/videoReconstructionEngine";

export type VideoBgWorkerPayload =
  | {
      task: "analyze";
      file: File;
      preferWebGpu: boolean;
    }
  | {
      task: "process";
      payload: VideoProcessPayload & {
        preferWebGpu: boolean;
        detectedBg?: VideoBackgroundDetection;
        bgControls?: VideoBgRemovalControls;
      };
    };

export type VideoBgWorkerResult =
  | {
      task: "analyze";
      width: number;
      height: number;
      durationSec: number;
      fps: number | null;
      sampledFrameCount: number;
      motionScore: number;
      background: VideoBackgroundDetection;
      candidates: Array<{
        id: number;
        label: string;
        pixelCount: number;
        areaRatio: number;
        bbox: { x: number; y: number; width: number; height: number };
        centroid: { x: number; y: number };
        selected: boolean;
      }>;
      selectedObjectIds: number[];
      confidence: number;
      previewWidth: number;
      previewHeight: number;
      previewRgbaBuffer: ArrayBuffer;
      previewMaskBuffer: ArrayBuffer;
      limitations: string[];
    }
  | {
      task: "process";
      buffer: ArrayBuffer;
      outputFormat: string;
      outputMime: string;
      outputName: string;
      width?: number;
      height?: number;
      durationSec?: number;
      usedFallbackEngine: "mediabunny-webcodecs" | "ffmpeg-wasm";
    };

const controllers = new Map<string, AbortController>();

function postEvent(
  event: WorkerEvent<VideoBgWorkerResult>,
  transfer: Transferable[] = []
): void {
  self.postMessage(event, transfer);
}

async function handleJob(jobId: string, commandPayload: VideoBgWorkerPayload): Promise<void> {
  const ac = new AbortController();
  controllers.set(jobId, ac);

  try {
    if (commandPayload.task === "analyze") {
      postEvent({
        type: "STAGE",
        jobId,
        stage: "decoding",
        message: "Analyzing video frames & backdrop...",
      });
      const report = await analyzeVideoScene(
        commandPayload.file,
        commandPayload.preferWebGpu
      );
      if (ac.signal.aborted) {
        throw new DOMException("Job cancelled", "AbortError");
      }

      const rgbaCopy = new Uint8ClampedArray(report.previewRgba);
      const maskCopy = new Float32Array(report.foreground.previewMask);

      postEvent(
        {
          type: "COMPLETE",
          jobId,
          result: {
            task: "analyze",
            width: report.width,
            height: report.height,
            durationSec: report.durationSec,
            fps: report.fps,
            sampledFrameCount: report.sampledFrameCount,
            motionScore: report.motionScore,
            background: report.background,
            candidates: report.foreground.candidates,
            selectedObjectIds: report.foreground.selectedObjectIds,
            confidence: report.foreground.confidence,
            previewWidth: report.foreground.previewWidth,
            previewHeight: report.foreground.previewHeight,
            previewRgbaBuffer: rgbaCopy.buffer,
            previewMaskBuffer: maskCopy.buffer,
            limitations: report.limitations,
          },
        },
        [rgbaCopy.buffer, maskCopy.buffer]
      );
      return;
    }

    const res = await reconstructBackgroundRemovedVideo(
      commandPayload.payload,
      {
        onStage: (stage, message) => {
          postEvent({ type: "STAGE", jobId, stage, message });
        },
        onProgress: (progress, message) => {
          postEvent({ type: "PROGRESS", jobId, progress, message });
        },
      },
      ac.signal
    );

    const buffer = await res.blob.arrayBuffer();
    postEvent(
      {
        type: "COMPLETE",
        jobId,
        result: {
          task: "process",
          buffer,
          outputFormat: res.outputFormat,
          outputMime: res.blob.type || "video/webm",
          outputName: res.outputName,
          width: res.width,
          height: res.height,
          durationSec: res.durationSec,
          usedFallbackEngine: res.usedFallbackEngine,
        },
      },
      [buffer]
    );
  } finally {
    controllers.delete(jobId);
  }
}

self.onmessage = (event: MessageEvent<WorkerCommand<VideoBgWorkerPayload>>) => {
  const cmd = event.data;
  if (!cmd) return;

  if (cmd.type === "CANCEL") {
    controllers.get(cmd.jobId)?.abort();
    return;
  }

  if (cmd.type === "PROCESS") {
    handleJob(cmd.jobId, cmd.payload).catch((err: unknown) => {
      if (err instanceof DOMException && err.name === "AbortError") {
        postEvent({ type: "CANCELLED", jobId: cmd.jobId });
        return;
      }
      if (typeof err === "object" && err !== null && "code" in err && "message" in err) {
        const typed = err as { code: string; message: string; recoverable?: boolean };
        postEvent({
          type: "ERROR",
          jobId: cmd.jobId,
          code: typed.code as never,
          message: typed.message,
          recoverable: typed.recoverable ?? true,
        });
        return;
      }
      postEvent({
        type: "ERROR",
        jobId: cmd.jobId,
        code: "UNKNOWN_ERROR",
        message: err instanceof Error ? err.message : "Video background removal failed.",
        recoverable: true,
      });
    });
  }
};
