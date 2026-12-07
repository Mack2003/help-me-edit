# Initial Project Assessment (Phase 01 Baseline)

> **Inspection Date:** 2026-12-06 | **Workspace:** `d:\Application_project\Help me EDIT`

---

## 1. Existing Project Condition

A full recursive inspection of the workspace (`Get-ChildItem -Force -Recurse -Depth 4` and `Test-Path .git`) confirmed that the repository was **completely empty** prior to Phase 01:
- **Source files:** None (`0` files).
- **Package manifests / lockfiles:** None (`package.json`, `pnpm-lock.yaml`, etc. absent).
- **Git repository:** Not initialized (`.git` absent).

---

## 2. Current Technologies

- **Runtime/Framework installed:** None.
- **Planned stack:** Evaluated and documented (not installed) in [Tech Stack](../architecture/TECH_STACK.md).

---

## 3. Existing Architecture

- **Existing application architecture:** None.
- **Planned architecture:** Documented in [System Architecture](../architecture/SYSTEM_ARCHITECTURE.md), [Folder Structure](../architecture/FOLDER_STRUCTURE.md), [Module Relationships](../architecture/MODULE_RELATIONSHIPS.md), [Data Flow](../architecture/DATA_FLOW.md), and [Worker Architecture](../architecture/WORKER_ARCHITECTURE.md).

---

## 4. Existing Documentation

- Prior to Phase 01, there were zero documentation files or AI instruction files (`AGENTS.md`, `README.md`, `.agents/`, or `project-knowledge/`).
- Phase 01 established `AGENTS.md`, `.agents/skills/` (index + 8 skills), and `project-knowledge/` without prematurely initializing application code.

---

## 5. Potential Architectural Concerns

1. **Licensing Compliance (`AGPL` / `GPL`):**
   - `@imgly/background-removal` is **AGPL-3.0** unless commercially licensed.
   - Default `@ffmpeg/core` bundles **GPL** codecs (e.g., `libx264`).
   - *Action:* Decide licensing posture (open-source AGPL/GPL vs. commercial/permissive LGPL + Apache-2.0 alternatives) before installing packages in Phases 03–04.
2. **Cross-Origin Isolation (`COOP` / `COEP`) Trade-Offs:**
   - Multi-threaded `ffmpeg.wasm` (`@ffmpeg/core-mt`) requires `SharedArrayBuffer`, which requires `COOP: same-origin` and `COEP: require-corp` headers.
   - Those headers can block third-party CDN assets lacking `Cross-Origin-Resource-Policy` headers.
   - *Action:* Self-host WASM/model assets under `/public` or use `credentialless` COEP / single-thread fallback (`@ffmpeg/core-st`).
3. **Browser Codec & GPU Fragmentation:**
   - Native Canvas `toBlob('image/avif')` is inconsistent; Firefox lacks WebCodecs AAC encoding and Firefox Android lacks WebCodecs; Safari added WebCodecs audio in v26 after video-only in 16.4.
   - *Action:* Enforce dynamic capability probing (`src/lib/capabilities/`) and fallback ladders.
4. **Browser Memory Ceilings on Video & Batch Processing:**
   - Simultaneous decoding or monolithic in-memory ZIP creation (`JSZip`) causes tab OOM crashes.
   - *Action:* Enforce bounded queues (`concurrency = 1` for heavy video/AI), streaming `fflate` ZIPs, `Transferable` buffers, and pre-flight video eligibility checks.
5. **Runtime AI Asset Weight & Privacy Promises:**
   - AI segmentation models are ~40–80 MB. Fetching silently from third-party CDNs contradicts "zero external dependency" expectations unless self-hosted or explicitly disclosed.

---

## 6. Recommended Future Development Approach

Follow a **bottom-up, vertical-slice phased rollout** ([Implementation Plan](IMPLEMENTATION_PLAN.md)):
1. **Phase 02 (App Foundation):** Initialize Next.js + TypeScript + Tailwind CSS v4 + selective `shadcn/ui`, build shared layout/nav, magic-byte validation, capability probing, bounded queue primitives, and unit/component test harness.
2. **Phase 03 (Image Tools):** Deliver highest-frequency, lowest-risk domain first (Canvas + `@jsquash/*` + `fflate` streaming ZIP + resolved image BG removal engine).
3. **Phase 04 (Audio Tools):** Introduce `@ffmpeg/ffmpeg` worker singleton + Web Audio waveform/trimming once COOP/COEP and FFmpeg licensing are finalized.
4. **Phase 05 (Video Tools):** Build WebCodecs + `mediabunny` primary pipeline, pre-flight eligibility analyzer, FFmpeg fallback, and video background removal (`longpipe` or `@mediapipe/tasks-vision`).
5. **Phase 06 (Optimization & QA):** Cross-browser matrix verification, memory leak audits, accessibility, and performance benchmarking.
