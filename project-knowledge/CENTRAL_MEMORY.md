# CENTRAL MEMORY — Project Brain & Knowledge Index

> **Start here before any substantial task.** Read [AGENTS.md](../AGENTS.md) for mandatory operating rules, then follow the links below to inspect only the documents and skills relevant to your work.
> **Rule:** Keep this file concise. It is an **index and summary**, never a duplicate of detailed sub-documents.

---

## 1. Product Identity & Objectives

- **Identity:** A **local-first, privacy-preserving browser media processing platform** for Images, Video, Audio, and Batch Processing.
- **Core Objective:** Enable users to convert, compress, resize, trim, and remove backgrounds from media directly on their own device in the browser, avoiding server-side uploads and external processing APIs.
- **Details:** [Product Vision](product/PRODUCT_VISION.md) | [Features](product/FEATURES.md) | [User Flows](product/USER_FLOWS.md) | [Product Decisions](product/PRODUCT_DECISIONS.md)

---

## 2. Current Development Phase & Status

- **Active Phase:** **All Core Phases + Multi-Stage Background Removal Engine Completed & Verified** — See [Development Status](development/DEVELOPMENT_STATUS.md) and [Completed Features](development/COMPLETED_FEATURES.md).
- **Repository Condition:** Next.js `16.5.0` App Router (`--webpack` mode per ADR-010), Tailwind v4 design system, `public/images/*.webp` studio imagery, `public/ffmpeg/{mt,st}/` + `ffmpeg-worker.js`, `public/mediapipe/wasm/`, `src/lib/` core infrastructure (composable `PipelineStep` orchestrator, `spriteSheet.ts`, `frameTransform.ts`, `imageEncoder.ts`, modular audio DSP/extractor/live-FX fragments), Server Component `<ToolRouteShell>` + `<Suspense>` wrappers across all 7 studio routes (`images`, `audio`, `audio-extractor`, `videos`, `frame-extractor`, `sprite-sheet`, `batch-processing`), Vitest unit/component suites, and Playwright Chromium E2E specs are implemented and passing.
- **Status & Roadmap:** [Project Assessment](development/PROJECT_ASSESSMENT.md) | [Development Status](development/DEVELOPMENT_STATUS.md) | [Implementation Plan](development/IMPLEMENTATION_PLAN.md) | [Completed Features](development/COMPLETED_FEATURES.md) | [Next Tasks](development/NEXT_TASKS.md) | [Known Issues](development/KNOWN_ISSUES.md)

---

## 3. Technology Stack (Installed vs. Planned)

| Layer | Candidate(s) | Status |
|---|---|---|
| Framework & Language | Next.js `^16.5.0` (App Router, `--webpack`) + React `^19.3.1` + TypeScript `^6.0.3` | **Installed (Phase 02–03)** |
| Styling & UI Primitives | Tailwind CSS v4 + custom `shadcn/ui`-style primitives + `lucide-react` | **Installed (Phase 02–03)** |
| Batch ZIP Archiving | `fflate` `^0.8.3` (MIT, streaming) | **Installed (Phase 02)** |
| Image Conversion / Resize | `@jsquash/avif`, `webp`, `jpeg`, `png`, `resize` (Apache-2.0) + Canvas | **Installed (Phase 03)** |
| Image Background Removal | `@huggingface/transformers` + `onnx-community/ormbg-ONNX` (WebGPU/WASM) + `Xenova/modnet` (WASM portrait) + Guided Matte/Chroma Engine (Apache-2.0) | **Installed & Upgraded (ADR-013)** |
| Audio Processing | `@ffmpeg/ffmpeg` + `@ffmpeg/util` (MIT) + self-hosted `@ffmpeg/core{-mt}` (GPL-2.0+) + Web Audio API | **Installed (Phase 04)** |
| Video Conversion & Packaging | WebCodecs API + `mediabunny` (MPL-2.0) + `@ffmpeg/ffmpeg` fallback | **Installed (Phase 05)** |
| Video Background Removal | `@mediapipe/tasks-vision` (`ImageSegmenter`, Apache-2.0) + `public/mediapipe/wasm/` | **Installed (Phase 05)** |
| Execution & Acceleration | Web Workers + WebGPU / WebGL2 / WASM | Image, Audio & Video active; Phase 06 tuning |

Full evaluation, licenses, trade-offs, and alternatives: [Tech Stack Evaluation](architecture/TECH_STACK.md).

---

## 4. Main Application Modules & Architecture Overview

Seven user-facing tool routes share a unified local-first SSR `<ToolRouteShell>` + `<Suspense>` core and composable `PipelineStep` infrastructure:
1. **Image Tools** (`features/images`): Format conversion (PNG/JPG/WebP/AVIF), resize, compression, background removal, batch + ZIP.
2. **Audio Tools** (`features/audio`): Edit, normalize loudness (`loudnorm`/`dynaudnorm`), 3-band EQ, spectral denoise, silence trim, speed/pitch/reverse, middle cut-out, sequential join/mix, live Web Audio preview, and format conversion (MP3/Opus/WAV/FLAC/AAC/OGG).
3. **Audio Extractor** (`features/audio-extractor`): Inspect video audio streams (`mediabunny`) and extract via lossless bitstream copy or chain directly into audio edits & conversion.
4. **Video Tools** (`features/videos`): Format conversion, compression, resizing, resolution & FPS conversion, audio preservation, video eligibility analysis + background removal.
5. **Frame Extractor** (`features/frame-extractor`): Video frame extraction by FPS cadence or single-frame stepping, interactive aspect crop/refit presets (`1:1`, `16:9`, `9:16`, `4:5`, banners, custom), multi-format image encoding, and ZIP export built atop composable `src/lib/pipeline/` + `src/lib/media/` primitives.
6. **Sprite Sheet** (`features/sprite-sheet`): Manual sprite frame upload & **Auto Sprite Sheet Generator** (`Video Crop [Square 1:1 default] -> Frame Extraction [uniform serial naming] -> AI Background Removal -> Serial Sprite Sheet`), drag/click tile swapping, reverse/bounce/shift, custom grid & sheet dimensions, alignment, pixel-art nearest crispness, animated FPS preview, and PNG/WebP/JPEG/AVIF + JSON Atlas + CSS + ZIP export (`src/lib/media/spriteSheet.ts`).
7. **Batch Processing** (`features/batch-processing`): Bounded multi-file queue, per-item progress, retry, cancel, single download, and streaming ZIP download.

**Architectural Flow:** `App Router Shell (RSC)` -> `Feature Studio ("use client")` -> `Bounded Queue & Validation Gate` -> `Dedicated Web Workers / GPU Engines` -> `Blob Output & Cleanup`.

**Architecture Docs:**
- [System Architecture](architecture/SYSTEM_ARCHITECTURE.md)
- [Proposed Folder Structure](architecture/FOLDER_STRUCTURE.md)
- [Module Relationships](architecture/MODULE_RELATIONSHIPS.md)
- [Data Flow](architecture/DATA_FLOW.md)
- [Worker Architecture](architecture/WORKER_ARCHITECTURE.md)
- [Tech Stack](architecture/TECH_STACK.md)

---

## 5. Key Architectural Decisions (Summary)

- **ADR-001:** Strict local-first client execution; zero remote media uploads.
- **ADR-002:** Domain-specific engine selection over a single monolithic FFmpeg-for-everything bundle (jSquash/Canvas for images, WebCodecs+Mediabunny primary for video, FFmpeg.wasm targeted for audio & fallback).
- **ADR-003:** Streaming `fflate` preferred over `JSZip` for memory-safe ZIP exports.
- **ADR-004:** Bounded concurrency queues and off-main-thread Web Workers mandatory for all media transforms.
- **ADR-012:** MediaPipe `ImageSegmenter` (`"VIDEO"` mode) + `mediabunny` + FFmpeg.wasm fallback for video pipelines.
- **ADR-013:** Multi-stage client-side AI background removal (`ormbg-ONNX` `fp16` WebGPU + `Xenova/modnet` WASM-only portrait + chroma protection + guided edge matting + quality gate fallback).

- **ADR-014:** Video BG Removal Rebuild (`VideoBgMaskStudio`, `ormbg-ONNX` + `ObjectTracker`, foreground-first YCbCr Chroma Key, 3-zone Trimap + Guided Filter, VP9 alpha export).
- **ADR-015:** Modular Audio Editing Suite (`src/lib/audio/` DSP + Web Audio live FX preview) & Composable Video Audio Extractor (`/audio-extractor`).
- **ADR-016:** Sprite Sheet Studio (`src/lib/media/spriteSheet.ts`) and Instant RSC `<ToolRouteShell>` + `<Suspense>` Per-Route Chunk Isolation.

Full decision log: [Architectural Decisions](decisions/ARCHITECTURAL_DECISIONS.md) | [Changelog](decisions/CHANGELOG.md) | [Audio Research](research/AUDIO_EDITING_AND_EXTRACTION_RESEARCH.md).

---

## 6. Design & Engineering Standards Index

| Design Docs | Engineering Standards |
|---|---|
| [Design System](design/DESIGN_SYSTEM.md) | [Security Standards](engineering/SECURITY_STANDARDS.md) |
| [UI/UX Guidelines](design/UI_UX_GUIDELINES.md) | [Performance Standards](engineering/PERFORMANCE_STANDARDS.md) |
| [Component Inventory](design/COMPONENT_INVENTORY.md) | [Media Processing Standards](engineering/MEDIA_PROCESSING_STANDARDS.md) |
| [Reference Analysis](design/REFERENCE_ANALYSIS.md) | [Testing Standards](engineering/TESTING_STANDARDS.md) |
| | [Coding Conventions](engineering/CODING_CONVENTIONS.md) |

---

## 7. Specialized AI Skills Index

Consult [Skills Discovery Guide](../.agents/skills/README.md) before loading skills:
- [01 — Next.js Frontend](../.agents/skills/nextjs-frontend/SKILL.md)
- [02 — Software Architecture](../.agents/skills/software-architecture/SKILL.md)
- [03 — Premium UI/UX](../.agents/skills/ui-ux-engineering/SKILL.md)
- [04 — Media Processing](../.agents/skills/media-processing/SKILL.md)
- [05 — Security & Data Safety](../.agents/skills/security-data-safety/SKILL.md)
- [06 — Performance Optimization](../.agents/skills/performance-optimization/SKILL.md)
- [07 — Testing & Quality](../.agents/skills/testing-quality/SKILL.md)
- [08 — Development Workflow](../.agents/skills/development-workflow/SKILL.md)

---

## 8. Known Limitations & Current Priorities

**Unresolved / Known Gaps:**
- Live interactive inspection of `bgeraser.com` and `findutils.com` via Chrome DevTools could not run (`KI-01`); `"video formats dot com"` URL remains unverified (`KI-02`).
- Cross-browser E2E testing ran on Chromium; Firefox and WebKit E2E certification remains open (`KI-10`), and `@ffmpeg/core*` carries GPL-2.0+ unless replaced with an LGPL build (`KI-04`).

**Status:** Core platform and upgraded multi-stage background removal are verified; see [Next Tasks](development/NEXT_TASKS.md) and [Known Issues](development/KNOWN_ISSUES.md).

---

## 9. Instructions for Updating Project Memory

1. Update **only** the documents affected by your task (never rewrite unrelated files).
2. Never duplicate full specifications across files — link with relative paths instead.
3. Never mark a feature complete in `COMPLETED_FEATURES.md` until implemented and verified per [Testing Standards](engineering/TESTING_STANDARDS.md).
4. Record architectural/stack/contract changes in [Architectural Decisions](decisions/ARCHITECTURAL_DECISIONS.md) **before** coding.
5. Verify all relative links resolve after updating documentation.
