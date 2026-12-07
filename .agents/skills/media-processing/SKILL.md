# SKILL 04 â€” Media Processing Engineering

## 1. Purpose

Design and implement reliable, high-quality, browser-native media processing pipelines for images, video, audio, background removal/segmentation, and ZIP archiving â€” grounded in verified library capabilities, codec compatibility, licensing constraints, and deterministic fallbacks.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Implementing or modifying image, video, or audio conversion, compression, resizing, trimming, or background removal.
- Evaluating, integrating, or upgrading media codecs, WASM modules, WebCodecs pipelines, AI segmentation models, or ZIP generators.
- Handling format compatibility, metadata preservation/stripping, or video eligibility analysis.

## 3. Responsibilities

- Select and integrate verified browser media engines for each domain:
  - **Images:** `@jsquash/*` (AVIF, WebP, MozJPEG, OxiPNG, resize) + Canvas/OffscreenCanvas/ImageBitmap for fast native transforms + `@imgly/background-removal` (evaluate AGPL vs self-hosted ONNX/alternatives before adopting in proprietary products).
  - **Video:** WebCodecs (`VideoDecoder`/`VideoEncoder`) paired with `mediabunny` (MPL-2.0 muxing/demuxing for MP4/WebM/MKV/MOV) as primary hardware-accelerated path; `@ffmpeg/ffmpeg` (MIT wrapper / GPL core â€” verify licensing!) as controlled fallback for unsupported codecs/containers; `longpipe` (MIT) or `@mediapipe/tasks-vision` (Apache-2.0) + WebGL2/WebGPU compositing for video segmentation/background removal.
  - **Audio:** `@ffmpeg/ffmpeg` (MP3, Opus, WAV, FLAC, AAC, trimming, bitrate/sample-rate) and/or Web Audio API (`AudioContext`/`OfflineAudioContext` for decoding/waveform/resampling) + `mediabunny` where WebCodecs audio is supported.
  - **Archives:** `fflate` (MIT, streaming, worker-friendly, tiny footprint) preferred over `JSZip` for batch ZIP export.
- Implement pre-flight **video eligibility analysis** before video background removal (duration, resolution, FPS, codec decodability, memory budget, audio track presence, GPU/WebGL2/WebGPU readiness).
- Preserve audio tracks during video format/resolution/FPS conversion whenever compatible with the target container/codec (or transcode audio cleanly when container rules require it).

## 4. Engineering Principles

- **Verify Before Assuming:** Never assume a browser supports a codec (e.g., Firefox lacks WebCodecs AAC encoding; Safari <26 lacked WebCodecs `AudioEncoder`; Safari/Firefox Canvas `toBlob('image/avif')` is inconsistent). Always probe dynamically (`VideoDecoder.isConfigSupported`, `VideoEncoder.isConfigSupported`, `AudioEncoder.isConfigSupported`, `MediaCapabilities`).
- **Right Tool for the Job:** Use lightweight native/jSquash WASM codecs for images rather than booting a ~30 MB FFmpeg WASM core just to convert PNG to WebP.
- **License Awareness:** Explicitly respect copyleft boundaries (`@imgly/background-removal` is AGPL-3.0 unless commercially licensed; `@ffmpeg/core` includes GPL components like x264 unless compiled LGPL-only). Record any license decision in `TECH_STACK.md` and `ARCHITECTURAL_DECISIONS.md`.
- **Stream & Chunk Where Possible:** Use streaming ZIP creation (`fflate`) and streaming demux/mux (`mediabunny`) to avoid duplicating full media payloads in RAM.

## 5. Implementation Standards

- **Image Pipeline:**
  - Decode safely (`createImageBitmap` or jSquash WASM decoders), apply EXIF orientation properly, strip sensitive EXIF/GPS metadata by default (with explicit opt-in if metadata retention is added later).
  - Support PNG, JPG/JPEG, WebP, AVIF (and evaluate GIF/BMP/TIFF read support).
- **Video Pipeline:**
  - Run eligibility & codec probe before allocating encoders/models.
  - Preserve aspect ratio by default during resizing; align output dimensions to even integers (required by H.264/VP9/AV1 chroma subsampling, e.g., `width % 2 === 0`).
  - Handle Variable Frame Rate (VFR) and Constant Frame Rate (CFR) timestamps accurately during FPS conversion so audio/video stay in sync.
  - Video background removal: run segmentation per frame on GPU delegate (WebGPU/WebGL2), composite mask cleanly, re-encode with WebCodecs + mux original/transcoded audio track via `mediabunny`.
- **Audio Pipeline:**
  - Support MP3, Opus (Ogg/WebM), WAV (PCM), FLAC, and M4A/AAC conversions with configurable bitrate (e.g., 64â€“320 kbps), sample rate (e.g., 16k/44.1k/48k Hz), channels, and start/end trim timestamps.
  - Validate trim ranges (`0 <= start < end <= duration`) before executing worker commands.
- **Archive Pipeline:**
  - Stream processed blobs/buffers incrementally into `fflate.Zip`, deduplicating colliding output filenames (`photo (1).webp`, `photo (2).webp`).

## 6. Architecture Requirements

- Each media domain (`images`, `videos`, `audio`) implements a typed `ProcessingEngine` interface inside `src/features/<domain>/services/` backed by dedicated worker scripts.
- Format metadata (extensions, MIME types, container-codec matrix, default settings) lives centrally in `src/lib/media/formats.ts` (once implemented).
- Hardware/codec capability detection lives in `src/lib/capabilities/` and feeds both UI option filtering (disabling/warning on unsupported targets) and engine selection.

## 7. Things to Avoid

- Loading FFmpeg.wasm for simple image conversions that Canvas or jSquash handle in a fraction of the bundle size and time.
- Assuming `SharedArrayBuffer` / `@ffmpeg/core-mt` is available without `self.crossOriginIsolated === true` (COOP/COEP headers); always provide a single-threaded fallback or gate cleanly.
- Encoding odd-pixel video dimensions (e.g., `1920x1079`), which causes WebCodecs/x264 encoder errors.
- Dropping audio silently during video conversion without informing the user or preserving compatible streams.
- Fetching remote AI models silently from undocumented third-party CDNs without disclosure or self-hosting configuration.

## 8. Required References

- [project-knowledge/architecture/TECH_STACK.md](../../../project-knowledge/architecture/TECH_STACK.md)
- [project-knowledge/engineering/MEDIA_PROCESSING_STANDARDS.md](../../../project-knowledge/engineering/MEDIA_PROCESSING_STANDARDS.md)
- [project-knowledge/architecture/WORKER_ARCHITECTURE.md](../../../project-knowledge/architecture/WORKER_ARCHITECTURE.md)

## 9. Expected Deliverables

- Verified, capability-probed processing engines per media type.
- Explicit codec/container compatibility matrices and graceful fallbacks.
- Accurate progress reporting, clean cancellation, and valid output files verified in real browsers.

## 10. Validation Checklist

- [ ] Codec and container support probed dynamically via WebCodecs/browser APIs before encoding.
- [ ] Output files play/open cleanly and pass magic-byte + metadata checks (dimensions, duration, audio sync).
- [ ] Video resizing enforces even pixel dimensions and preserves aspect ratio unless unlocked.
- [ ] Audio preservation verified on video conversions; eligibility check blocks/warns on oversized/unsupported videos before background removal.
- [ ] ZIP archive opens cleanly with deduplicated filenames and non-corrupted entries.
- [ ] Licensing and runtime model asset origins documented in `TECH_STACK.md`.

## 11. Related Project Memories

- [project-knowledge/product/FEATURES.md](../../../project-knowledge/product/FEATURES.md)
- [project-knowledge/engineering/PERFORMANCE_STANDARDS.md](../../../project-knowledge/engineering/PERFORMANCE_STANDARDS.md)
- [project-knowledge/engineering/SECURITY_STANDARDS.md](../../../project-knowledge/engineering/SECURITY_STANDARDS.md)
