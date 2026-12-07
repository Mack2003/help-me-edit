# Media Processing Standards

## 1. Image Processing Standards

- **Formats:** Support input/output across PNG, JPG/JPEG, WebP, and AVIF; evaluate BMP/GIF/TIFF decoding cleanly.
- **Engine Routing:**
  - Use `createImageBitmap` / `OffscreenCanvas` for fast native decoding/resizing and PNG/JPG/WebP when granular codec flags are not needed.
  - Use `@jsquash/*` WASM codecs (`avif`, `webp`, `jpeg`, `oxipng`, `resize`) for reliable cross-browser **AVIF encoding**, high-quality Lanczos resizing, and MozJPEG/OxiPNG compression.
- **Background Removal:** Multi-stage automatic router (`image-analyser` + `model-router` choosing `ormbg-ONNX` `fp16` on WebGPU, `Xenova/modnet` WASM-only for constrained portraits, or chroma-key foreground-protected fallback), Fast Guided Filter edge refinement, edge-only color decontamination, strict `Original RGB + Refined Alpha` preservation, and quality-gate retry (see [Background Removal Implementation](BACKGROUND_REMOVAL_IMPLEMENTATION.md)). Produce true RGBA transparency (PNG/WebP/AVIF output) or user-selected solid background; verify alpha edges cleanly against dark/light checkerboards.

---

## 2. Video Processing Standards

- **Primary Pipeline:** Use **WebCodecs** + **Mediabunny** (`mediabunny`) whenever `VideoDecoder.isConfigSupported()` and `VideoEncoder.isConfigSupported()` pass for the target codec/container.
- **Fallback Pipeline:** Fall back to `@ffmpeg/ffmpeg` when a browser lacks the required WebCodecs codec (e.g., Firefox missing AAC audio encode or unsupported container codecs).
- **Geometry & Sync Rules:**
  - Enforce **even pixel dimensions** (`width % 2 === 0 && height % 2 === 0`) when resizing for YUV 4:2:0 codecs (H.264/VP9/AV1).
  - Preserve aspect ratio by default.
  - Preserve original timestamps / resample FPS cleanly without drifting audio/video sync.
- **Audio Preservation:** Copy or transcode audio streams automatically during format/resolution/FPS changes unless the user explicitly chooses "Remove audio".
- **Pre-Flight Eligibility Analysis (Video BG Removal):**
  - Inspect resolution, duration, FPS, codec decodability, audio track, and WebGPU/WebGL2 readiness before starting segmentation.
  - Enforce clear device-safe warnings/thresholds (e.g., warn on >1080p or long durations; suggest downscale/trim first).

---

## 3. Audio Processing Standards

- **Required Conversions:** MP3 ↔ Opus, WAV ↔ MP3, WAV → FLAC, plus compatible container variants (Ogg/WebM Opus, M4A/AAC where supported).
- **Controls:** Bitrate (`64–320 kbps`), sample rate (`16000`, `44100`, `48000 Hz`), channel mode (`Original`, `Mono`, `Stereo`), and precise start/end trimming (`0 <= start < end <= duration`).
- **Validation:** Guard against zero-length or inverted trim ranges before invoking FFmpeg worker commands.

---

## 4. Batch & ZIP Archive Standards

- Use **streaming `fflate`** inside a worker/async pipeline for ZIP assembly.
- Include only `completed` items in the ZIP; exclude `failed` and `cancelled` items.
- Deduplicate and sanitize filenames deterministically.

---

**Related:** [Tech Stack](../architecture/TECH_STACK.md) | [Features](../product/FEATURES.md) | [Testing Standards](TESTING_STANDARDS.md)
