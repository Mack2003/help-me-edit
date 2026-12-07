# Performance & Device Optimization Standards

## 1. Non-Negotiable Rules

1. **Main-Thread Protection:** All decoding, encoding, AI segmentation, and ZIP creation MUST run off the main UI thread (Web Workers / GPU backends).
2. **Bounded Concurrency:** Never run unbounded `Promise.all` over user batches. Enforce workload-tiered concurrency:
   - **Heavy (Video transcode, Video BG removal, Image AI BG removal):** `1` active job at a time.
   - **Medium (Audio FFmpeg transcode):** `1` active job per reusable FFmpeg worker singleton.
   - **Light (Image conversion/resize via jSquash/Canvas):** `min(4, max(1, (navigator.hardwareConcurrency || 2) - 1))`.
3. **Zero-Copy Worker Transfers:** Pass `File` handles directly or transfer ownership of `ArrayBuffer`s (`postMessage(msg, [buffer])`) rather than copying multi-megabyte buffers.
4. **Immediate Release:** Release `ImageBitmap`, `VideoFrame`, `AudioData`, canvases, and intermediate buffers as soon as each item completes or cancels.

---

## 2. Lazy Loading & Asset Caching

- **Route Bundle Discipline:** Landing (`/`) and navigation shells load **zero** WASM or AI runtime bytes.
- **WebP-First Static Imagery:** All static site/UI images in `public/images/` MUST be encoded as optimized **WebP** (never heavy raw PNG/JPEG) sized appropriately for their display container, with `priority` reserved strictly for the above-the-fold hero visual and `loading="lazy"` for below-the-fold assets.
- **On-Demand Engine Loading:** Dynamically import codec/AI engines only when the user opens the relevant tool or starts a job.
- **Warm Batch Reuse:** Reuse an initialized worker/model session across items in the same batch rather than re-loading 25–84 MB assets per file.

---

## 3. Capability Detection & Fallback Ladder

Probe once via `src/lib/capabilities/`:
1. **Image AI BG Removal:** Automatic router (`ormbg-ONNX` `fp16` on WebGPU -> `ormbg`/`modnet` `fp32` on WASM -> uniform-backdrop `chroma-only`) with `QuotaExceededError` uncached retry and quality-gate single fallback retry. Note: `modnet` explicitly skips `webgpu` (`blockedProviders: ["webgpu"]`) per `BACKGROUND_REMOVAL_MODELS.md`.
2. **Video Transcode:** `WebCodecs + Mediabunny` (hardware accelerated) -> `@ffmpeg/ffmpeg` (`-mt` if `crossOriginIsolated`, else `-st`).
3. **Video Segmentation:** `WebGPU` -> `WebGL2` -> block/warn if neither GPU delegate is available.

---

## 4. UI Rendering Efficiency

- Throttle worker `PROGRESS` updates (`>= 100ms` interval or `>= 2%` delta).
- Generate downscaled thumbnails (`<= 256px`) for queue cards instead of storing full-resolution `data:` URLs in React state.

---

**Related:** [Worker Architecture](../architecture/WORKER_ARCHITECTURE.md) | [Data Flow](../architecture/DATA_FLOW.md) | [Media Processing Standards](MEDIA_PROCESSING_STANDARDS.md)
