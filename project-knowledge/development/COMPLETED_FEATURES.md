# Completed Features

> **Rule:** Only features that have been **implemented and verified** against [Testing Standards](../engineering/TESTING_STANDARDS.md) may be listed here.

---

## Phase 01 — Project Foundation
- [x] **Repository Inspection & Baseline Assessment** ([PROJECT_ASSESSMENT.md](PROJECT_ASSESSMENT.md)).
- [x] **Root Agent Instruction Manual** ([AGENTS.md](../../AGENTS.md)).
- [x] **AI Skills System** ([.agents/skills/README.md](../../.agents/skills/README.md) + 8 `SKILL.md` guides).
- [x] **Central AI Memory System** ([CENTRAL_MEMORY.md](../CENTRAL_MEMORY.md) + interconnected knowledge docs).

## Phase 02 — Application Foundation
- [x] **Next.js 16 App Router & Security Headers** — `COOP: same-origin`, `COEP: require-corp`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; verified `window.crossOriginIsolated === true` in Chromium.
- [x] **Design System & Shared UI Components** — Tailwind CSS v4 `@theme inline` tokens, light/dark `ThemeToggle`, `AppHeader`, `ToolSwitcher`, `MediaDropzone`, `ValidationErrorBanner`, `QueueList`, `QueueItemCard`, `BatchSummaryBar`, `ToolErrorBoundary`, and `CapabilityNotice`.
- [x] **Core Infrastructure (`src/lib/`)** — Magic-byte validation (`magicBytes.ts`), device capability probe (`probeCapabilities.ts`), bounded queue scheduler (`boundedQueue.ts`), typed worker client (`workerClient.ts`), streaming `fflate` ZIP exporter + filename sanitizer (`zipExporter.ts`, `sanitizeFilename.ts`), and `ObjectUrlRegistry`.

## Phase 03 — Image Tools
- [x] **WebP-First Visual Assets** — 6 optimized self-hosted WebP images (`public/images/*.webp`, ~260 KB total) rendered across `/` and `/image-tools` with `0` console errors and `0` horizontal overflow at `1440px` and `390px`.
- [x] **Image Studio (`/image-tools`)** — `@jsquash/*` conversion (PNG, JPEG, WebP, AVIF), Lanczos3 resizing, quality presets, multi-stage client-side AI background removal (`ormbg-ONNX` WebGPU/WASM + `Xenova/modnet` WASM portrait + illumination-adaptive fine-detail/text-on-page extraction + outline-protected chroma & solid `1.0` core alpha lock + Fast Guided Filter edge matting + quality gate fallback), optional `MaskEditor`, `ImageComparisonSlider`, spoofed-file rejection, and verified ZIP export (`tests/e2e/platform.spec.ts`).

## Phase 04 — Audio Tools
- [x] **Audio Studio (`/audio-tools`)** — Self-hosted `@ffmpeg/ffmpeg` (`public/ffmpeg/ffmpeg-worker.js` + `{mt,st}` WASM cores), Web Audio waveform preview with Trim + Cut-Out highlights and live non-destructive FX preview (`Gain`, 3-Band EQ, `High/Low-Pass`, `Compressor`, `Speed`), MP3/Opus/WAV/FLAC/AAC/OGG conversion, start/end trim, middle cut-out splicing, EBU R128 loudness normalization, spectral denoise, silence trimming, speed/pitch shift, reverse, echo, stereo width, multi-track sequential Join (`concat`) / Mix (`amix`), and batch ZIP export.
- [x] **Video Audio Extractor (`/audio-extractor`)** — Composable studio pairing `mediabunny` video audio-track probing (`codec`, `sampleRate`, `channels`, multi-track selection) + optional zero-loss bitstream copy (`-c:a copy`) or the shared Audio Studio editor/converter (`AudioEditSections` + `AudioProcessingEngine`) for MP4, WebM, MKV & MOV inputs.

## Phase 05 — Video Tools
- [x] **Video Studio (`/video-tools`)** — `mediabunny` + WebCodecs transcoding (`synthetic.webm` -> `synthetic.mp4`), FFmpeg.wasm fallback, even-pixel resizing, FPS & audio controls, pre-flight `VideoEligibilityCard`, and rebuilt foreground-first multi-stage video background removal (`src/features/videos/background-removal/`: `VideoBgMaskStudio`, `ormbg-ONNX` keyframes + `ObjectTracker`, foreground-protected YCbCr Chroma Key with adaptive neutral-backdrop luma weighting, illumination-adaptive fine-detail/text-on-page extraction keeping letters & hollow `O` counters crisp, 3-zone trimap alpha matting locking solid body cores to `1.0`, color-aware pocket cleaning + temporal stabilization, boundary-only despill, and VP9 dual-plane alpha `WebM` export verified end-to-end on `synthetic-cutout.webm`, `apple-green-e2e-cutout.webm`, & `text-page-e2e-cutout.webm`).

## Phase 06 — Unified Batch Converter & Quality Hardening
- [x] **Batch Converter (`/batch-converter`)** — `BatchEngineRegistry` mixed-media routing (`tiny.png` -> `tiny.webp`, `tone.wav` -> `tone.opus`, `synthetic.webm` -> `synthetic.mp4`), kind filter tabs, and verified mixed ZIP export (`tests/e2e/platform.spec.ts`).
- [x] **Video Frame Extractor & Composable Pipelines (`/frame-extractor`)** — Local video frame extraction (`mediabunny` `VideoSampleSink` primary + HTML5 `<video>` fallback) with FPS interval/single-frame stepping (`-1`/`+1 Frame`), aspect ratio & reframing (`Original`, `1:1`, `16:9`, `4:3`, `9:16`, `4:5`, `3:4`, `3:1` banner, `21:9`, `Custom`, drag focus overlay), multi-format local encoding (`WebP`, `JPEG`, `PNG`, `AVIF`) with quality/lossless controls, and ZIP export; built atop reusable `PipelineStep` (`src/lib/pipeline/pipelineComposer.ts`), `frameTransform.ts`, and `imageEncoder.ts` primitives.
- [x] **Sprite Sheet Generator & Auto Sprite Pipeline (`/sprite-sheet`)** — Browser-native sprite sheet studio matching `spritesheetgenerator.online` workflows:
  - **Manual Images -> Sprite Sheet:** multi-image upload with automatic batch/filename serial ordering (`03`, `30`, `042`, `50`, `0102`), collapsible Individual Sprite Frames tray (`SpriteFrameTray.tsx`), click-to-swap & drag-reorder tiles, move/duplicate/reverse/bounce/shift sequences, Auto/Fixed Grid/Exact Pixel Sheet dimensions, tile sizing, spacing/padding, 9-point anchor alignment, transparent margin trimming, pixel-art nearest crispness, animated FPS preview, live file size & ZIP bundle calculation (`KB`/`MB`) with recalculation progress loader on quality/format changes, and WebP (default)/PNG/JPEG/AVIF + TexturePacker JSON + CSS + ZIP export (`src/lib/media/spriteSheet.ts`).
  - **Auto Sprite Sheet Generator (Video -> BG Remove -> Sheet):** integrated video upload + draggable aspect crop overlay (`VideoCropPreview.tsx`, Square `1:1` default or custom presets/dimensions), extraction cadence + single-row live calculation overview (`fps × selected seconds = calculated frames`) with auto-updated `Max Frames`, uniform serial filename formatting (`<prefix>_0001_0-00s.png`), automatic on-device AI background removal per frame (`ImageProcessingEngine` + modal perimeter backdrop recovery for edge-grazing cropped sprites), and automatic serial sprite sheet layout & export (`autoSpritePipeline.ts`, `useAutoSpriteSheet.ts`, `AutoSpritePipelinePanel.tsx`).
- [x] **SSR Route Shells & Per-Feature Suspense Isolation** — All 7 studio routes wrapped in React Server Component `<ToolRouteShell>` + `<Suspense>` so each route loads only its own JS/WASM bundle cleanly after instant SSR shell render.
- [x] **Test Suite & Benchmark** — 17 Vitest files (87 tests including `videoBgRemoval.test.ts`, `background-removal.test.ts`, `spriteSheet.test.ts`, `format.test.ts`, `audioEffectsAndExtractor.test.ts`, and `frameExtractor.test.ts`) and all 12 Playwright Chromium E2E tests verified.
