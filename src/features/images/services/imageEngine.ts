import { getRecommendedLightConcurrency } from "@/config/limits";
import type {
  ImageWorkerPayload,
  ImageWorkerResult,
} from "@/features/images/types";
import { BoundedQueueScheduler } from "@/lib/workers/boundedQueue";
import { TypedWorkerClient } from "@/lib/workers/workerClient";
import type { ProcessingStage } from "@/types/media";

export interface ImageEngineCallbacks {
  onStage?: (stage: ProcessingStage, message?: string) => void;
  onProgress?: (progress: number, message?: string) => void;
}

/**
 * Coordinates image conversion, resizing, compression, and background removal
 * behind bounded concurrency and reusable Web Worker instances.
 */
export class ImageProcessingEngine {
  private readonly lightScheduler: BoundedQueueScheduler;
  private readonly heavyScheduler = new BoundedQueueScheduler(1);
  private readonly convertClient: TypedWorkerClient<ImageWorkerPayload, ImageWorkerResult>;
  private readonly bgClient: TypedWorkerClient<ImageWorkerPayload, ImageWorkerResult>;

  constructor(hardwareConcurrency = 4) {
    const lightConcurrency = getRecommendedLightConcurrency(hardwareConcurrency);
    this.lightScheduler = new BoundedQueueScheduler(lightConcurrency);

    const createConvertWorker = () =>
      new Worker(new URL("../workers/image.worker.ts", import.meta.url), {
        type: "module",
      });
    const createBgWorker = () =>
      new Worker(
        new URL("../background-removal/workers/background-removal.worker.ts", import.meta.url),
        { type: "module" }
      );

    this.convertClient = new TypedWorkerClient(createConvertWorker);
    this.bgClient = new TypedWorkerClient(createBgWorker);
  }

  enqueueJob(
    jobId: string,
    payload: ImageWorkerPayload,
    callbacks: ImageEngineCallbacks = {}
  ): Promise<ImageWorkerResult> {
    const isBgRemoval = payload.options.mode === "remove-bg";
    const scheduler = isBgRemoval ? this.heavyScheduler : this.lightScheduler;
    const client = isBgRemoval ? this.bgClient : this.convertClient;

    return scheduler.enqueue({
      id: jobId,
      run: (signal) =>
        client.runJob({
          jobId,
          payload,
          signal,
          hardTerminateOnCancel: isBgRemoval,
          onStage: callbacks.onStage,
          onProgress: callbacks.onProgress,
        }),
    });
  }

  cancelJob(jobId: string): void {
    this.lightScheduler.cancel(jobId);
    this.heavyScheduler.cancel(jobId);
  }

  cancelAll(): void {
    this.lightScheduler.cancelAll();
    this.heavyScheduler.cancelAll();
  }

  dispose(): void {
    this.cancelAll();
    this.convertClient.dispose();
    this.bgClient.dispose();
  }
}
