# System Architecture

## 1. Architectural Style

The platform follows a **Local-First Modular Feature-Sliced Architecture** built on Next.js App Router:
- **Presentation & Routing Layer (`src/app`, `src/components`):** Thin Next.js Server Component shells for fast static delivery and SEO, paired with Client Component studio workspaces.
- **Feature Domain Layer (`src/features/*`):** Self-contained feature slices (`images`, `videos`, `audio`, `batch-processing`), each encapsulating its own UI components, hooks, engine adapter services, worker bridges, and types.
- **Core Infrastructure Layer (`src/lib/*`, `src/workers/*`):** Shared magic-byte validation, device/codec capability detection, bounded queue scheduling, streaming ZIP archiving, and Web Worker execution runtimes.

---

## 2. Core Architectural Principles

1. **Zero Server-Side Media Processing:** Next.js serves static pages, UI assets, and (optionally self-hosted) WASM/ONNX assets. All media decoding, filtering, segmentation, encoding, and archiving execute strictly in the client browser.
2. **Off-Main-Thread Compute:** Heavy processing runs inside Web Workers (or GPU-accelerated contexts) so UI rendering, progress updates, and cancellation remain responsive.
3. **Engine Adapter Abstraction:** Third-party libraries (`@jsquash/*`, `mediabunny`, `@ffmpeg/ffmpeg`, `@mediapipe/tasks-vision`/`longpipe`, `fflate`) sit behind internal engine interfaces in `services/`, preventing vendor lock-in across UI code.
4. **Dynamic Capability Routing:** Before processing, `lib/capabilities` inspects browser APIs (`WebCodecs`, `WebGPU`, `WebGL2`, `crossOriginIsolated`/`SharedArrayBuffer`, `OffscreenCanvas`) to choose the fastest safe backend or display honest warnings.
5. **Strict Unidirectional Dependencies:** `app -> features -> components -> lib/workers -> types/config`.

---

## 3. High-Level Topology

```text
+-------------------------------------------------------------------+
|                        Next.js App Router                         |
|   Server Shell (Layouts, SEO, Navigation, Static Tool Shells)     |
+---------------------------------+---------------------------------+
                                  | dynamic("use client")
                                  v
+-------------------------------------------------------------------+
|                   Feature Studios (src/features)                  |
|    [Images]        [Videos]        [Audio]       [Batch Queue]    |
+--------+---------------+--------------+----------------+----------+
         |               |              |                |
         v               v              v                v
+-------------------------------------------------------------------+
|                    Shared Core (src/lib & workers)                |
|  File Validation | Capabilities | Bounded Scheduler | fflate ZIP  |
+--------+---------------+--------------+----------------+----------+
         |               |              |
         v               v              v
+-------------------------------------------------------------------+
|                Browser Execution Backends (On-Device)             |
|  jSquash/Canvas  | WebCodecs+Mediabunny | FFmpeg.wasm | WebGPU/GL |
+-------------------------------------------------------------------+
```

---

**Related:** [Folder Structure](FOLDER_STRUCTURE.md) | [Module Relationships](MODULE_RELATIONSHIPS.md) | [Data Flow](DATA_FLOW.md) | [Worker Architecture](WORKER_ARCHITECTURE.md) | [Tech Stack](TECH_STACK.md)
