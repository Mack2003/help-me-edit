# SKILL 06 â€” Performance and Device Optimization

## 1. Purpose

Keep the browser responsive and prevent out-of-memory (OOM) crashes across low-end laptops, phones, and high-end workstations by enforcing bounded concurrency, off-main-thread execution, zero-copy buffer transfers, lazy loading, and hardware-aware fallbacks.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Designing or modifying Web Workers, batch queues, concurrency limits, or job scheduling.
- Decoding/encoding large images, multi-minute videos, or audio batches.
- Loading WASM binaries or AI models (ONNX/WebGPU/MediaPipe/Longpipe).
- Optimizing React render performance during live progress updates or large batch lists.

## 3. Responsibilities

- Keep heavy CPU/GPU/WASM processing off the UI main thread inside Web Workers (with clean fallback only when a browser API genuinely lacks Worker support).
- Implement **bounded processing queues** calibrated to device capability (`navigator.hardwareConcurrency`, `navigator.deviceMemory` where available, WebGPU/WebGL2 availability).
- Minimize `ArrayBuffer` copies by transferring `Transferable` buffers across `postMessage` boundaries and using `File.slice()` / streams for large files.
- Lazy-load codecs and AI model weights only when the user opens or invokes that specific tool, caching downloaded models via Browser Cache API / IndexedDB where appropriate.
- Throttle progress updates and virtualize/optimize queue UI rendering so 50-file batches never stutter the UI.

## 4. Engineering Principles

- **Bounded Concurrency Always:** Never process 20 videos or decode 50 high-res images simultaneously. Default to conservative concurrency (e.g., 1 heavy video/AI job at a time; 2â€“4 lightweight image jobs bounded by `Math.min(4, Math.max(1, (hardwareConcurrency || 2) - 1))`).
- **Release Immediately:** Drop intermediate `Uint8Array`, `OffscreenCanvas`, `ImageBitmap`, and `VideoFrame` references immediately after each item finishes, before starting the next queued item.
- **Measure Before Adding Complexity:** Do not build speculative WebGPU compute shaders or custom worker pools without verified bottleneck data; start with clean bounded workers and transferables.
- **Graceful Degradation:** Probe WebGPU -> WebGL2 -> multi-threaded WASM -> single-threaded WASM/CPU fallback transparently.

## 5. Implementation Standards

- **Transferables:** Pass `[buffer]` in `worker.postMessage(payload, [buffer])` for `ArrayBuffer` ownership transfer rather than structured-cloning multi-megabyte buffers.
- **Streaming & Chunking:** Use `File` / `ReadableStream` / `fflate` streaming rather than concatenating huge intermediate arrays.
- **Progress Throttling:** Throttle worker-to-main-thread progress events (e.g., max 10â€“15 Hz or >= 1â€“2% delta) so React does not re-render hundreds of times per second.
- **Lazy Code, Model & WebP Asset Optimization:**
  - Landing page and navigation routes load zero WASM/AI code.
  - All static UI imagery (`public/images/*.webp`) MUST be optimized WebP with bounded dimensions and `sizes` attributes, prioritizing fast LCP and minimal bandwidth.
  - Tool routes dynamically import their worker wrapper and initialize WASM/ONNX runtimes only on tool mount or first job start, displaying clear "Loading engine..." progress.
- **Worker Lifecycle:** Reuse initialized heavy workers (e.g., FFmpeg.wasm or loaded ONNX session) across items in the same batch instead of re-downloading/re-instantiating per file, but terminate idle/cancelled workers cleanly when needed to reclaim WASM heap memory.

## 6. Architecture Requirements

- Centralized capability detector (`src/lib/capabilities/`) probes WebGPU, WebGL2, WebCodecs, `SharedArrayBuffer`/`crossOriginIsolated`, `OffscreenCanvas`, and logical core count once and caches the profile.
- Shared bounded queue scheduler (`src/lib/media/` or `src/features/batch-processing/`) enforces per-engine concurrency limits (`heavy: 1`, `medium: 2`, `light: up to 4`).

## 7. Things to Avoid

- Running `Promise.all(files.map(processFile))` without a concurrency limiter.
- Keeping decoded `ImageData` or raw frames for every file in React state.
- Generating full-resolution `data:` base64 URLs for thumbnails instead of downscaled `createImageBitmap` / object URLs.
- Re-initializing a 30 MB WASM runtime or 50 MB AI model for every single file in a batch.
- Shipping heavy media libraries in `_app` / root layout client bundles.

## 8. Required References

- [project-knowledge/engineering/PERFORMANCE_STANDARDS.md](../../../project-knowledge/engineering/PERFORMANCE_STANDARDS.md)
- [project-knowledge/architecture/WORKER_ARCHITECTURE.md](../../../project-knowledge/architecture/WORKER_ARCHITECTURE.md)
- [project-knowledge/architecture/DATA_FLOW.md](../../../project-knowledge/architecture/DATA_FLOW.md)

## 9. Expected Deliverables

- Bounded queue scheduler with explicit concurrency rules per workload class.
- Zero-copy transferable worker messaging and throttled progress events.
- Capability detection module with documented fallback ladder.
- Lazy-loaded tool bundles with zero WASM overhead on initial home route.

## 10. Validation Checklist

- [ ] Batch of 20+ images executes via bounded queue without freezing UI scroll/clicks.
- [ ] Large video/audio conversion runs in Web Worker; main thread remains interactive (cancel button responds immediately).
- [ ] `postMessage` uses `Transferable` objects for large binary payloads.
- [ ] WASM/AI assets are not requested until user selects or runs the corresponding tool.
- [ ] Heap memory stabilizes after batch completion and queue clear (no monotonic leak across repeated runs).

## 11. Related Project Memories

- [project-knowledge/architecture/TECH_STACK.md](../../../project-knowledge/architecture/TECH_STACK.md)
- [project-knowledge/engineering/MEDIA_PROCESSING_STANDARDS.md](../../../project-knowledge/engineering/MEDIA_PROCESSING_STANDARDS.md)
