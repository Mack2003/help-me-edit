export interface QueueTask<TResult = unknown> {
  id: string;
  run: (signal: AbortSignal) => Promise<TResult>;
}

/**
 * Bounded concurrency scheduler ensuring media pipelines never decode or process
 * unbounded files simultaneously. Supports per-task cancellation and clean disposal.
 */
export class BoundedQueueScheduler {
  private readonly maxConcurrency: number;
  private readonly pending: Array<{
    task: QueueTask<unknown>;
    controller: AbortController;
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
  }> = [];
  private readonly active = new Map<string, AbortController>();

  constructor(maxConcurrency: number) {
    this.maxConcurrency = Math.max(1, Math.floor(maxConcurrency));
  }

  enqueue<TResult>(task: QueueTask<TResult>): Promise<TResult> {
    const controller = new AbortController();

    return new Promise<TResult>((resolve, reject) => {
      this.pending.push({
        task,
        controller,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  cancel(taskId: string): boolean {
    const activeController = this.active.get(taskId);
    if (activeController) {
      activeController.abort(new DOMException("Job cancelled", "AbortError"));
      return true;
    }

    const pendingIndex = this.pending.findIndex((entry) => entry.task.id === taskId);
    if (pendingIndex >= 0) {
      const [removed] = this.pending.splice(pendingIndex, 1);
      removed?.controller.abort(new DOMException("Job cancelled", "AbortError"));
      removed?.reject(new DOMException("Job cancelled", "AbortError"));
      return true;
    }

    return false;
  }

  cancelAll(): void {
    while (this.pending.length > 0) {
      const entry = this.pending.shift();
      entry?.controller.abort(new DOMException("Queue cancelled", "AbortError"));
      entry?.reject(new DOMException("Queue cancelled", "AbortError"));
    }

    for (const controller of this.active.values()) {
      controller.abort(new DOMException("Queue cancelled", "AbortError"));
    }
  }

  get activeCount(): number {
    return this.active.size;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  private drain(): void {
    while (this.active.size < this.maxConcurrency && this.pending.length > 0) {
      const next = this.pending.shift();
      if (!next) break;

      const { task, controller, resolve, reject } = next;
      if (controller.signal.aborted) {
        reject(new DOMException("Job cancelled", "AbortError"));
        continue;
      }

      this.active.set(task.id, controller);

      Promise.resolve()
        .then(() => {
          if (controller.signal.aborted) {
            throw new DOMException("Job cancelled", "AbortError");
          }
          return task.run(controller.signal);
        })
        .then(resolve, reject)
        .finally(() => {
          this.active.delete(task.id);
          this.drain();
        });
    }
  }
}
