# Worker Architecture & Concurrency Model

## 1. Why Workers Are Mandatory

Media decoding, WASM codecs, FFmpeg transcoding, AI segmentation, and ZIP compression are CPU/memory-intensive. Running them on the main UI thread freezes scrolling, disables the Cancel button, and triggers browser "Page Unresponsive" dialogs.

---

## 2. Worker Topology

| Worker | Responsibility | Lifecycle Strategy |
|---|---|---|
| **Image Worker** (`image.worker.ts`) | jSquash WASM encode/decode, `OffscreenCanvas` resize/transcode | Pool of `1..N` workers (capped at `min(4, max(1, cores - 1))`); idle timeout cleanup |
| **Image BG Worker** (`src/features/images/background-removal/workers/background-removal.worker.ts`) | Multi-stage AI segmentation (`ormbg` / `modnet` / chroma), Fast Guided Filter matte refinement, quality-gate retry | Dedicated singleton worker per tab; lazy-loaded on first BG removal; concurrency = `1`; transfers output & `alphaMaskBuffer` |
| **Video BG Worker** (`src/features/videos/background-removal/workers/videoBg.worker.ts`) | Multi-keyframe scene/background analysis, ORMBG keyframe segmentation + coarse-to-fine temporal tracking, foreground-protected chroma key, trimap/guided edge refinement & WebM VP9 alpha reconstruction | Dedicated singleton worker; lazy-loaded on scene analysis or video BG removal; concurrency = `1`; transfers preview/output buffers |
| **Audio Worker** (`audio.worker.ts`) | FFmpeg.wasm audio transcode, trim, resample | Singleton reusable worker (avoids reloading ~30 MB WASM per file); bounded concurrency = `1` (FFmpeg instance handles 1 active command cleanly) |
| **Archive Worker / Async Stream** (`fflate`) | Streaming ZIP generation across completed batch blobs | On-demand async streaming via `fflate`; terminated/GC'd once ZIP Blob completes |

> **Important Note on WebGL2 / WebGPU / AudioContext in Workers:** Some browser APIs vary in Worker support across Safari/Firefox (e.g., `AudioContext` is main-thread only; WebGL2 in `OffscreenCanvas` or WebGPU adapter availability inside Workers varies by browser version). Where a specific GPU/audio API requires main-thread access, keep heavy pixel/buffer work asynchronous/chunked via `requestAnimationFrame` / `OffscreenCanvas` transfer and probe support via `src/lib/capabilities/`.

---

## 3. Typed Worker Message Protocol

Every worker communicates through a strict discriminated union contract:

```ts
// Main -> Worker
type WorkerCommand<TPayload> =
  | { type: 'INIT'; requestId: string }
  | { type: 'PROCESS'; jobId: string; payload: TPayload }
  | { type: 'CANCEL'; jobId: string }
  | { type: 'DISPOSE' };

// Worker -> Main
type WorkerEvent<TResult> =
  | { type: 'READY'; requestId: string }
  | { type: 'STAGE'; jobId: string; stage: 'loading-engine' | 'decoding' | 'processing' | 'encoding' }
  | { type: 'PROGRESS'; jobId: string; progress: number; message?: string } // throttled 0..100
  | { type: 'COMPLETE'; jobId: string; result: TResult }
  | { type: 'CANCELLED'; jobId: string }
  | { type: 'ERROR'; jobId: string; code: EngineErrorCode; message: string; recoverable: boolean };
```

---

## 4. Cancellation & Error Recovery

- **Cooperative + Hard Cancellation:**
  - Lightweight/frame-loop engines (WebCodecs + Mediabunny, Canvas, segmentation loops) check `cancelledJobIds.has(jobId)` on every frame/chunk and abort cleanly while reusing the warm worker.
  - Monolithic WASM calls that cannot interrupt mid-call (e.g., single-shot synchronous WASM call or stuck FFmpeg `exec`) MUST support `worker.terminate()` on user Cancel, followed by lazy re-instantiation only if the user starts a new job.
- **Progress Throttling:** Workers throttle `PROGRESS` messages to at most once every `100ms` or `>= 2%` progress delta to prevent React render saturation.

---

**Related:** [System Architecture](SYSTEM_ARCHITECTURE.md) | [Data Flow](DATA_FLOW.md) | [Performance Standards](../engineering/PERFORMANCE_STANDARDS.md)
