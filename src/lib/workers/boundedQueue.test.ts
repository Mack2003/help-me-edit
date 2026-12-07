import { describe, expect, it } from "vitest";
import { BoundedQueueScheduler } from "./boundedQueue";

describe("BoundedQueueScheduler", () => {
  it("never exceeds maxConcurrency", async () => {
    const scheduler = new BoundedQueueScheduler(2);
    let currentRunning = 0;
    let maxObserved = 0;

    const tasks = Array.from({ length: 6 }, (_, i) =>
      scheduler.enqueue({
        id: `job-${i}`,
        run: async () => {
          currentRunning += 1;
          maxObserved = Math.max(maxObserved, currentRunning);
          await new Promise((r) => setTimeout(r, 15));
          currentRunning -= 1;
          return i;
        },
      })
    );

    const results = await Promise.all(tasks);
    expect(results).toEqual([0, 1, 2, 3, 4, 5]);
    expect(maxObserved).toBeLessThanOrEqual(2);
  });

  it("cancels queued and active tasks cleanly", async () => {
    const scheduler = new BoundedQueueScheduler(1);

    const firstPromise = scheduler.enqueue({
      id: "first",
      run: (signal) =>
        new Promise((resolve, reject) => {
          if (signal.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
          }
          const timer = setTimeout(() => resolve("done"), 200);
          signal.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    });

    const secondPromise = scheduler.enqueue({
      id: "second",
      run: async () => "second-ok",
    });

    const firstCheck = expect(firstPromise).rejects.toThrow();
    const secondCheck = expect(secondPromise).rejects.toThrow();

    expect(scheduler.cancel("second")).toBe(true);
    expect(scheduler.cancel("first")).toBe(true);

    await Promise.all([firstCheck, secondCheck]);
  });
});
