# Technology Stack Evaluation & Decisions

> **Status:** Phase 02 foundation (`next` `^16.5.0`, `react` `^19.3.1`, `typescript` `^6.0.3`, `tailwindcss` v4, `fflate` `^0.8.3`, `lucide-react` `^1.88.0`, `vitest`), Phase 03 image packages (`@jsquash/*`, `@huggingface/transformers`), Phase 04 audio packages (`@ffmpeg/ffmpeg`, `@ffmpeg/util`, `@ffmpeg/core`, `@ffmpeg/core-mt`), and Phase 05 video packages (`mediabunny`, `@mediapipe/tasks-vision` + self-hosted WASM in `public/mediapipe/wasm/`) are installed. Phase 06 unifies cross-domain batch orchestration without new runtime packages.

---

## 1. Frontend & UI Foundation

| Area | Candidate | Evaluation & Decision |
|---|---|---|
| **Framework** | **Next.js (App Router)** | **Purpose:** Routing, RSC static shells, metadata/SEO, asset bundling, optional COOP/COEP headers.<br>**Pros:** Fast initial loads via Server Components, built-in dynamic imports (`next/dynamic`), strong TypeScript ecosystem.<br>**Limitations:** Requires careful `"use client"` boundaries and Next config adjustments for WASM/Worker asset serving.<br>**Compatibility:** Node.js LTS build; modern browser output.<br>**License:** MIT.<br>**Alternatives:** Vite + React Router, Astro + React.<br>**Recommendation:** **Adopt (Phase 02).** |
| **Language** | **TypeScript (strict mode)** | **Purpose:** End-to-end type safety across UI, worker RPC contracts, and media option schemas.<br>**Pros:** Eliminates silent worker message mismatches and invalid codec option payloads.<br>**License:** Apache-2.0.<br>**Alternatives:** JavaScript + JSDoc.<br>**Recommendation:** **Adopt (Phase 02).** |
| **Styling** | **Tailwind CSS v4** | **Purpose:** Utility-first styling with CSS-first `@theme inline` design tokens.<br>**Pros:** Tiny runtime CSS, first-class dark mode & token mapping, native compatibility with `shadcn/ui`.<br>**Limitations:** CSS-first config (`@import "tailwindcss"`) differs from legacy `tailwind.config.js` patterns.<br>**License:** MIT.<br>**Alternatives:** CSS Modules, Vanilla Extract.<br>**Recommendation:** **Adopt (Phase 02).** |
| **UI Primitives** | **shadcn/ui (Radix / Base UI)** | **Purpose:** Accessible, owned-in-repo UI primitives (buttons, sliders, dialogs, tabs, progress, selects).<br>**Pros:** Zero opaque black-box dependency; full control over tokens, keyboard navigation, and bundle size.<br>**License:** MIT.<br>**Alternatives:** MUI, Chakra UI, Headless UI.<br>**Recommendation:** **Adopt selectively (Phase 02)** — copy only needed primitives. |

---

## 2. Image Processing & Background Removal

| Area | Candidate | Evaluation & Decision |
|---|---|---|
| **Image Conversion / Resize / Compression** | **jSquash (`@jsquash/*`) + Native Canvas / `OffscreenCanvas`** | **Purpose:** Encode/decode PNG, JPEG (MozJPEG), WebP (`libwebp`), AVIF (`libavif`), OxiPNG, and high-quality resize.<br>**Pros:** Browser-native Canvas handles basic PNG/JPG/WebP fast with 0 KB bundle; jSquash fills the critical **AVIF encoding gap** (native `canvas.toBlob('image/avif')` is inconsistent/unsupported across browsers) and provides granular quality/effort controls.<br>**Limitations:** Each jSquash WASM codec adds ~100 KB–1 MB+ (must be lazy-loaded per codec).<br>**Compatibility:** Any browser with WebAssembly (99%+).<br>**License:** Apache-2.0 (jSquash wrapper; underlying codecs carry BSD/MIT/royalty-free upstream notices).<br>**Alternatives:** Sharp (Node-only, not browser), ImageMagick WASM (heavy ~15+ MB), Browser Canvas alone (no reliable AVIF encode or MozJPEG control).<br>**Recommendation:** **Adopt hybrid (Phase 03)** — native Canvas/`OffscreenCanvas` for fast resize/basic transforms + lazy-loaded `@jsquash/*` codecs (`avif`, `webp`, `jpeg`, `oxipng`, `resize`) for high-quality conversion & compression. |
| **Image Background Removal** | **IMG.LY (`@imgly/background-removal`)** | **Purpose:** On-device AI subject segmentation & alpha matting.<br>**Pros:** Uses ONNX Runtime Web with **WebGPU acceleration** and **WASM CPU fallback**; high visual cutout quality; model weights (~40–80 MB) load dynamically at runtime and can be self-hosted via `@imgly/background-removal-data`.<br>**Limitations:** Large runtime model payload (first-run download); **LICENSE WARNING: GNU AGPL-3.0** unless a commercial license is purchased.<br>**Compatibility:** Modern browsers with WebAssembly + WebGPU (or WASM fallback).<br>**Alternatives:** `@huggingface/transformers` (Apache-2.0, e.g., RMBG/MODNet ONNX models), MediaPipe ImageSegmenter (Apache-2.0, lighter/faster but lower hair/product matting precision than ISNet/RMBG).<br>**Recommendation:** **Conditional — Resolve License First (ADR-005).** If the product is open-sourced under AGPL-3.0 or a commercial IMG.LY license is acquired, adopt `@imgly/background-removal` with self-hosted/explicitly disclosed weights; otherwise evaluate Apache-2.0 ONNX (`@huggingface/transformers` + permissive-licensed segmentation model) before Phase 03 implementation. |

---

## 3. Video Processing, Packaging & Segmentation

| Area | Candidate | Evaluation & Decision |
|---|---|---|
| **Video Processing (Encode/Decode)** | **WebCodecs API** | **Purpose:** Hardware-accelerated `VideoDecoder`, `VideoEncoder`, `AudioDecoder`, `AudioEncoder`.<br>**Pros:** Zero bundle size, dramatically faster and lower memory than software WASM encoding.<br>**Limitations:** Requires container muxer/demuxer; codec support depends on OS/browser (e.g., Firefox desktop v130+ lacks AAC audio encode; Safari added full audio WebCodecs in v26 after video-only in 16.4; Firefox Android lacks WebCodecs). Must probe dynamically with `isConfigSupported()`.<br>**License:** Browser standard (none).<br>**Alternatives:** FFmpeg.wasm software encode (slow, high RAM).<br>**Recommendation:** **Adopt as Primary Video Engine (Phase 05)** with FFmpeg.wasm fallback for unsupported codecs/browsers. |
| **Video Container Muxing / Demuxing** | **Mediabunny (`mediabunny`)** | **Purpose:** Zero-dependency JS/TS container reader/writer (MP4, WebM, MOV, MKV, MP3, WAV, FLAC, Ogg, ADTS) paired with WebCodecs.<br>**Pros:** Successor to `mp4-muxer`/`webm-muxer`, streams cleanly with WebCodecs packets, zero WASM overhead, built-in capability query helpers.<br>**Limitations:** Relies on WebCodecs (or raw PCM/extensions) for actual codec compression.<br>**License:** **MPL-2.0** (permissive for commercial apps; file-level copyleft only if modifying Mediabunny's own files).<br>**Alternatives:** `mp4box.js` (MP4 only, older API), FFmpeg.wasm (heavy).<br>**Recommendation:** **Adopt (Phase 05)** alongside WebCodecs. |
| **Video Segmentation / Background Removal** | **MediaPipe (`@mediapipe/tasks-vision`) vs. Longpipe (`longpipe`)** | **MediaPipe:** Google AI Edge `ImageSegmenter` (selfie/person segmentation). GPU delegate runs via **WebGL2** (paired optionally with WebGPU compositing), fast (~4–5 ms/frame on modern GPUs), **Apache-2.0**. Best suited for human/portrait subjects.<br>**Longpipe:** Real-time browser video/audio effects SDK built for **WebGPU with WebGL2 fallback**, supports virtual/blur backgrounds and auto-reframe in a single pipeline, **MIT License** (code + weights). Primarily designed around `MediaStream` pipelines — verify offline file-frame/Canvas/WebCodecs integration ergonomics before Phase 05.<br>**Recommendation:** **Evaluate MediaPipe vs. Longpipe in Phase 05 spike.** Prefer `longpipe` (MIT) if it cleanly processes offline frame/stream pipelines deterministically without real-time drop frames; otherwise use `@mediapipe/tasks-vision` (Apache-2.0) + custom WebGPU/WebGL2 compositor for deterministic frame-by-frame offline rendering. |

---

## 4. Audio Processing & Archiving

| Area | Candidate | Evaluation & Decision |
|---|---|---|
| **Audio Processing** | **FFmpeg.wasm (`@ffmpeg/ffmpeg`) + Web Audio API** | **Purpose:** Full audio format conversion (MP3 ↔ Opus, WAV ↔ MP3, WAV → FLAC), bitrate/sample-rate control, trimming; plus fallback video container/codec conversion.<br>**Pros:** Unmatched codec coverage (LAME MP3, libopus, FLAC, PCM WAV, AAC) in one battle-tested core; single-thread core (`@ffmpeg/core-st`) works without special headers.<br>**Limitations:** Heavy binary (~25–32 MB WASM); multi-thread core (`@ffmpeg/core-mt`) requires `SharedArrayBuffer` -> **COOP (`same-origin`) + COEP (`require-corp`) headers**; **LICENSE WARNING:** default `@ffmpeg/core` includes GPL components (GPL v2+ if bundling x264/GPL codecs — use an LGPL-compiled build or verify license compliance!).<br>**Alternatives:** `mediabunny` + WebCodecs (lacks MP3 encoding in many browsers and lacks full AAC on Firefox), `lamejs` (MP3 only, unmaintained).<br>**Recommendation:** **Adopt FFmpeg.wasm (Phase 04)** scoped to audio (+ video fallback) with single-threaded default / multi-threaded upgrade when `crossOriginIsolated` is active, paired with Web Audio API for lightweight waveform preview. Resolve GPL vs LGPL core build before shipping. |
| **ZIP Generation** | **fflate vs. JSZip** | **fflate:** ~3–10 KB minified, blazing fast, **true streaming** (`Zip` / `AsyncZipDeflate` / `ZipPassThrough`), built-in async worker support, **MIT License**. Note: inline worker mode uses `Blob` URLs (ensure CSP `worker-src 'self' blob:` allows it, or run inside our own worker).<br>**JSZip:** Much slower, loads full archive buffers in RAM (OOM risk on large video/image batches), larger bundle, MIT/GPLv3 dual license.<br>**Recommendation:** **Adopt `fflate` (Phase 03).** Reject `JSZip`. |

---

## 5. Execution & Hardware Acceleration

| Area | Candidate | Evaluation & Decision |
|---|---|---|
| **Background Execution** | **Web Workers** | **Purpose:** Isolate decoding, WASM, encoding, and ZIP work off the UI thread.<br>**License:** Web Standard.<br>**Recommendation:** **Mandatory** across all media domains (see [Worker Architecture](WORKER_ARCHITECTURE.md)). |
| **Acceleration** | **WebGPU + WebGL2 + WASM (SIMD/Threads)** | **Purpose:** Accelerate AI segmentation/matting (ONNX/MediaPipe/Longpipe) and frame compositing; run C/Rust codecs via WASM.<br>**Compatibility:** Probe via `src/lib/capabilities/` and always maintain a WASM/CPU fallback ladder.<br>**Recommendation:** **Adopt capability-probed tiered acceleration.** |

---

**Related:** [System Architecture](SYSTEM_ARCHITECTURE.md) | [Media Processing Standards](../engineering/MEDIA_PROCESSING_STANDARDS.md) | [Architectural Decisions](../decisions/ARCHITECTURAL_DECISIONS.md)
