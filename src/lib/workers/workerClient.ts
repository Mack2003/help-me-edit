import { PROGRESS_MIN_DELTA, PROGRESS_THROTTLE_MS } from "@/config/limits";
import type {
  EngineError,
  ProcessingStage,
  WorkerCommand,
  WorkerEvent,
} from "@/types/media";

export interface RunWorkerJobOptions<TPayload> {
  jobId: string;
  payload: TPayload;
  transfer?: Transferable[];
  signal?: AbortSignal;
  hardTerminateOnCancel?: boolean;
  onStage?: (stage: ProcessingStage, message?: string) => void;
  onProgress?: (progress: number, message?: string) => void;
}

/**
 * Typed RPC client over a browser Web Worker supporting progress throttling,
 * structured EngineError normalization, and cooperative or hard cancellation.
 */
export class TypedWorkerClient<TPayload, TResult> {
  private worker: Worker | null = null;
  private readonly factory: () => Worker;

  constructor(factory: () => Worker) {
    this.factory = factory;
  }

  private getOrCreateWorker(): Worker {
    if (!this.worker) {
      this.worker = this.factory();
    }
    return this.worker;
  }

  runJob(options: RunWorkerJobOptions<TPayload>): Promise<TResult> {
    const {
      jobId,
      payload,
      transfer = [],
      signal,
      hardTerminateOnCancel = false,
      onStage,
      onProgress,
    } = options;

    if (signal?.aborted) {
      return Promise.reject(new DOMException("Job cancelled", "AbortError"));
    }

    const worker = this.getOrCreateWorker();

    return new Promise<TResult>((resolve, reject) => {
      let lastProgressAt = 0;
      let lastProgressVal = -1;
      let settled = false;

      const cleanup = () => {
        worker.removeEventListener("message", handleMessage);
        worker.removeEventListener("error", handleError);
        signal?.removeEventListener("abort", handleAbort);
      };

      const finishReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const finishResolve = (res: TResult) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      };

      const handleAbort = () => {
        if (hardTerminateOnCancel) {
          this.dispose();
        } else {
          const cancelCmd: WorkerCommand<TPayload> = { type: "CANCEL", jobId };
          worker.postMessage(cancelCmd);
        }
        finishReject(new DOMException("Job cancelled", "AbortError"));
      };

      const handleError = (event: ErrorEvent) => {
        const engineError: EngineError = {
          code: "WORKER_CRASHED",
          message: event.message || "Processing worker encountered an unexpected error.",
          recoverable: true,
          suggestion: "Retry the file or reduce resolution/batch concurrency.",
        };
        this.dispose();
        finishReject(engineError);
      };

      const handleMessage = (event: MessageEvent<WorkerEvent<TResult>>) => {
        const msg = event.data;
        if (!msg || !("jobId" in msg) || msg.jobId !== jobId) return;

        switch (msg.type) {
          case "STAGE":
            onStage?.(msg.stage, msg.message);
            break;
          case "PROGRESS": {
            const now = Date.now();
            const clamped = Math.max(0, Math.min(100, Math.round(msg.progress)));
            const elapsed = now - lastProgressAt;
            const delta = Math.abs(clamped - lastProgressVal);
            if (
              clamped === 100 ||
              lastProgressVal < 0 ||
              elapsed >= PROGRESS_THROTTLE_MS ||
              delta >= PROGRESS_MIN_DELTA
            ) {
              lastProgressAt = now;
              lastProgressVal = clamped;
              onProgress?.(clamped, msg.message);
            }
            break;
          }
          case "COMPLETE":
            onProgress?.(100);
            finishResolve(msg.result);
            break;
          case "CANCELLED":
            finishReject(new DOMException("Job cancelled", "AbortError"));
            break;
          case "ERROR":
            finishReject({
              code: msg.code,
              message: msg.message,
              recoverable: msg.recoverable,
            } satisfies EngineError);
            break;
        }
      };

      worker.addEventListener("message", handleMessage);
      worker.addEventListener("error", handleError);
      signal?.addEventListener("abort", handleAbort, { once: true });

      const cmd: WorkerCommand<TPayload> = {
        type: "PROCESS",
        jobId,
        payload,
      };
      worker.postMessage(cmd, transfer);
    });
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
