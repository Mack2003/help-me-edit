# Phased Implementation Plan

> Each phase must finish with verified checks and targeted `project-knowledge/` updates before advancing.

---

## Phase 01 — Project Foundation (Current)
- Inspect existing repository and produce baseline assessment ([Project Assessment](PROJECT_ASSESSMENT.md)).
- Establish `AGENTS.md`, `.agents/skills/README.md`, and 8 specialized skills.
- Establish `project-knowledge/` central memory, architecture blueprints, tech stack evaluation, design guidelines, reference analysis, and engineering standards.
- **Exit Criteria:** All foundation docs and skills exist, all links resolve, zero premature application code created.

---

## Phase 02 — Application Foundation
- Initialize Git (if desired by user) and Next.js (App Router, TypeScript strict, Tailwind CSS v4, ESLint).
- Configure `globals.css` design tokens (`@theme inline`) and selective `shadcn/ui` primitives.
- Implement core `src/lib/` primitives:
  - `file-validation/` (magic-byte inspection + limits)
  - `capabilities/` (WebGPU, WebGL2, WebCodecs, `crossOriginIsolated`, worker support)
  - `workers/` (typed worker RPC client + bounded queue scheduler)
  - `archive/` (`fflate` streaming ZIP wrapper + filename sanitizer)
  - `utilities/` (byte/duration formatters, tracked `URL.createObjectURL` cleanup)
- Build responsive shell (`layout/`, `Dropzone`, `QueueList`, `QueueItemCard`, `ErrorBoundary`, landing page `/`).
- Set up test runners (Vitest + Testing Library + Playwright for browser verification).
- **Exit Criteria:** Landing shell, navigation, validation, capability probe, and shared queue UI pass unit, component, and responsive browser checks; ADR logged for COOP/COEP policy.

---

## Phase 03 — Image Tools
- Implement `/image-tools` workspace and `features/images/`.
- Build `image.worker.ts` combining Canvas/`OffscreenCanvas` + lazy-loaded `@jsquash/*` codecs (PNG, JPG/JPEG, WebP, AVIF).
- Implement resize (aspect-ratio lock, fit modes), compression quality controls, and before/after comparison preview.
- Resolve licensing ADR for image background removal (`@imgly/background-removal` AGPL/commercial vs. Apache-2.0 ONNX alternative) and implement background removal pipeline.
- Integrate batch queue + `fflate` ZIP download.
- **Exit Criteria:** Passes full 11-point [Testing Standards](../engineering/TESTING_STANDARDS.md) matrix across single & multi-file image batches.

---

## Phase 04 — Audio Tools
- Finalize FFmpeg licensing ADR (LGPL build vs GPL compliance) and COOP/COEP header strategy.
- Implement `/audio-tools` workspace and `features/audio/`.
- Build reusable singleton `audio.worker.ts` wrapping `@ffmpeg/ffmpeg` (single-threaded default, multi-threaded when `crossOriginIsolated`) + Web Audio waveform/trim preview.
- Support MP3 ↔ Opus, WAV ↔ MP3, WAV → FLAC, bitrate/sample-rate/channel config, trimming, and batch ZIP export.
- **Exit Criteria:** Validated audio conversions, accurate trim ranges, cancellation (`worker.terminate()`), and verified output playback.

---

## Phase 05 — Video Tools
- Implement `/video-tools` workspace and `features/videos/`.
- Build primary WebCodecs + `mediabunny` pipeline (`video.worker.ts`) for format conversion, compression, resizing (even dimensions), FPS conversion, and audio preservation.
- Add controlled `@ffmpeg/ffmpeg` fallback for codecs/browsers lacking WebCodecs encode/decode support.
- Implement pre-flight **Video Eligibility Analyzer** before video background removal.
- Conduct MediaPipe (`@mediapipe/tasks-vision`) vs. `longpipe` offline frame-processing spike, log ADR, and implement video background removal with preserved audio.
- **Exit Criteria:** Verified video conversions, audio sync, eligibility gating, cancellation, and browser matrix documentation.

---

## Phase 06 — Unified Batch Converter, Optimization & Quality Hardening
- Implement `/batch-converter` (`features/batch-processing/`) routing mixed/multi-file jobs through `engineRegistry`.
- Tune worker concurrency, lazy model caching (Cache API / IndexedDB), and memory ceilings across low-end and high-end devices.
- Full Playwright E2E suite across Chromium, Firefox, and WebKit (where supported), WCAG AA accessibility audit, and memory leak profiling.
- **Exit Criteria:** Zero P0/P1 known issues, documented browser matrix, and verified production build.

---

**Related:** [Development Status](DEVELOPMENT_STATUS.md) | [Next Tasks](NEXT_TASKS.md) | [Architectural Decisions](../decisions/ARCHITECTURAL_DECISIONS.md)
