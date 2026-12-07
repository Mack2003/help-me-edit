# Security & Data Safety Standards

## 1. Local-First Privacy Mandate

- **Zero User-Media Transmission:** No image, video, audio file, thumbnail, waveform, filename, or EXIF/ID3 metadata may ever be uploaded or logged to external servers.
- **Documented Static Fetches Only:** Any external network request (ideally eliminated by self-hosting WASM binaries and AI model weights under `/public`) MUST be explicitly documented below and disclosed in the UI before first model download.
  - *Self-hosted static assets:* `@ffmpeg/core*` (`public/ffmpeg/`), `@mediapipe/tasks-vision` WASM (`public/mediapipe/wasm/`), `public/images/*.webp`.
  - *Documented runtime model fetches (cached locally after first run):* `onnx-community/ormbg-ONNX` & `Xenova/modnet` ONNX weights via Hugging Face Hub (`@huggingface/transformers`), and `selfie_segmenter.tflite` via `storage.googleapis.com` (`@mediapipe/tasks-vision`). Zero user media bytes are ever transmitted to these origins.

---

## 2. File Validation Gate (`src/lib/file-validation/`)

Never trust `file.name` or `file.type` alone. Before enqueueing any file:
1. **Header / Magic-Byte Inspection:** Read only the leading header slice (`file.slice(0, 4100)`) and verify magic bytes:
   - **Images:** PNG (`89 50 4E 47`), JPEG (`FF D8 FF`), WebP (`RIFF....WEBP`), AVIF (`ftypavif` / `ftypavis`), GIF (`GIF87a`/`GIF89a`).
   - **Video / Containers:** MP4/MOV (`ftyp`), WebM/MKV (`1A 45 DF A3` EBML).
   - **Audio:** MP3 (`ID3` or MPEG frame sync `FF FB`/`FF F3`/`FF F2`), WAV (`RIFF....WAVE`), FLAC (`fLaC`), Ogg/Opus (`OggS`), AAC ADTS (`FF F1`/`FF F9`).
2. **Dimension & Decompression Bomb Protection:** Parse image/video headers or probe decoded bounds against configurable safety ceilings (e.g., max pixel area, max file size tier warning) before allocating full framebuffers.

---

## 3. Memory, Object URL & Metadata Hygiene

- **Object URLs:** Every `URL.createObjectURL()` call must be registered in a cleanup tracker and revoked via `URL.revokeObjectURL()` on replace, item removal, queue clear, or unmount.
- **Media Frame Cleanup:** Every `VideoFrame`, `AudioData`, and `ImageBitmap` MUST be closed in `try/finally` blocks.
- **XSS Prevention:** Never inject user filenames, EXIF tags, or ID3 tags via `dangerouslySetInnerHTML`. Render all metadata strictly as React text nodes.
- **Image Privacy:** Strip EXIF/GPS metadata by default during image conversion/compression.

---

## 4. ZIP Archive & Browser Header Security

- **ZIP Path Traversal Prevention:** Sanitize all entry names passed to `fflate` (strip `..`, leading `/` or `\`, drive letters, control characters; deduplicate colliding names safely).
- **Content Security Policy (CSP) & Isolation:**
  - Prefer `'wasm-unsafe-eval'` over `'unsafe-eval'` when configuring CSP for WASM codecs.
  - Document `COOP` / `COEP` configuration in [Architectural Decisions](../decisions/ARCHITECTURAL_DECISIONS.md) before enabling `SharedArrayBuffer`.

---

**Related:** [Testing Standards](TESTING_STANDARDS.md) | [Performance Standards](PERFORMANCE_STANDARDS.md) | [Data Flow](../architecture/DATA_FLOW.md)
