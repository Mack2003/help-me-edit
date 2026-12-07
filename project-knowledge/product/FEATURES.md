# Product Features Specification

> **Status:** Planned specification. None of these features are implemented yet (see [Development Status](../development/DEVELOPMENT_STATUS.md)).

---

## 1. Image Tools (`features/images`)

- **Format Conversion:** Convert between PNG, JPG/JPEG, WebP, AVIF (and inspect additional read formats such as BMP/GIF/TIFF during Phase 03).
- **Resizing:** Target width/height, percentage scale, aspect-ratio lock, fit modes (contain/cover/exact), prevent accidental upscaling toggle.
- **Compression:** Quality slider, compression presets (Balanced, Smallest, Lossless/Near-Lossless), live/post-process size delta (`%` saved).
- **Background Removal:** Local on-device subject segmentation producing transparent PNG/WebP or optional solid-color backdrop, with before/after split comparison.
- **Batch & ZIP:** Multi-file dropzone, bounded parallel processing, individual download, and bulk ZIP export.

---

## 2. Video Tools (`features/videos`)

- **Format Conversion:** Transcode/remux between web-friendly containers and codecs (e.g., MP4 H.264/HEVC/AV1, WebM VP9/AV1, MKV/MOV input support based on probed codec support).
- **Compression:** Bitrate / CRF-equivalent quality presets and target resolution scaling to reduce file size locally.
- **Resizing & Resolution Conversion:** Standard presets (1080p, 720p, 480p, custom even-pixel dimensions) preserving aspect ratio by default.
- **Frame-Rate Conversion:** Target FPS options (e.g., Original, 60, 30, 24, 15 fps) with timestamp/audio sync preservation.
- **Audio Preservation:** Keep original audio stream (stream-copy/remux when container-compatible) or transcode cleanly; optional "Mute / Remove audio".
- **Video Eligibility Analysis (Pre-Background Removal):** Inspect duration, resolution, FPS, codec decodability, audio track, and GPU/WebGL2/WebGPU readiness *before* starting video background removal; warn or block cleanly if device limits are exceeded.
- **Video Background Removal:** Frame-by-frame local segmentation + compositing (transparent WebM/alpha where supported, solid color, or blur replacement) with preserved audio.

---

## 3. Audio Tools (`features/audio`)

- **Format Conversions:**
  - MP3 ↔ Opus (Ogg/WebM)
  - WAV ↔ MP3
  - WAV → FLAC
  - Additional supported conversions (e.g., M4A/AAC, OGG Vorbis, FLAC → MP3/Opus/WAV).
- **Audio Compression:** Bitrate presets and custom CBR/VBR bitrate selection.
- **Audio Trimming:** Start/end timestamp inputs and interactive range/waveform scrubber preview.
- **Codec Configuration:** Bitrate (kbps), sample rate (Hz, e.g., 16k / 44.1k / 48k), and channel count (Mono / Stereo / Original).

---

## 4. Batch Processing Engine (`features/batch-processing`)

- **Multi-File Ingestion:** Drag-and-drop, file picker, additive queue ("Add more files" without wiping current results).
- **Bounded Queue & Progress:** Per-file stage (`Queued`, `Validating`, `Loading Engine`, `Processing %`, `Completed`, `Failed`, `Cancelled`) + aggregate batch progress bar.
- **Controls:** Global settings vs. per-file override, **Cancel** (single job or entire batch), **Retry** failed items without reprocessing completed items, **Remove** item, **Clear** queue.
- **Outputs:** Individual file download + **Download All as ZIP** (skipping failed/cancelled items, deduplicating filenames).

---

**Related:** [User Flows](USER_FLOWS.md) | [Implementation Plan](../development/IMPLEMENTATION_PLAN.md) | [Media Processing Standards](../engineering/MEDIA_PROCESSING_STANDARDS.md)
