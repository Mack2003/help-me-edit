# Proposed Folder Structure (Phase 02+ Blueprint)

> **Important:** This structure is a **planned architectural blueprint** for Phase 02+. Do **not** create empty `src/` directories during Phase 01.

---

## 1. Proposed Directory Layout

```text
src/
├── app/                          # Next.js App Router routes & layouts
│   ├── layout.tsx                # Root layout, fonts, theme provider, header/footer shell
│   ├── page.tsx                  # Landing / platform hub (RSC)
│   ├── image-tools/              # Image conversion, compression, resize, BG removal
│   ├── video-tools/              # Video conversion, compression, resize, FPS, BG removal
│   ├── frame-extractor/          # Frame extraction by FPS, aspect reframing & ZIP export
│   ├── audio-tools/              # Audio editing, live FX preview, join/mix & conversion
│   ├── audio-extractor/          # Video audio-track inspection & lossless/edited extraction
│   ├── sprite-sheet/             # Sprite sheet atlas packer, tile swapper & FPS preview
│   └── batch-converter/          # Unified multi-media batch workspace
│
├── components/                   # Reusable cross-feature UI components (no domain logic)
│   ├── ui/                       # shadcn/ui primitives (button, slider, select, progress, etc.)
│   ├── layout/                   # BrandLogo, Navbar, ToolSwitcher, Footer, PrivacyBadge
│   ├── upload/                   # Dropzone, FilePicker, ValidationAlert
│   ├── media/                    # ImagePreview, ComparisonSlider, AudioPlayer, VideoPreview, VideoCropPreview
│   ├── processing/               # QueueList, QueueItemCard, ProgressBar, BatchActionBar
│   └── shared/                   # ErrorBoundary, CapabilityBanner, FormatBadge, SeoStructuredData, ToolRouteShell
│
├── features/                     # Feature-sliced domain modules
│   ├── images/
│   │   ├── components/           # ImageSettingsPanel, BgRemovalControls
│   │   ├── hooks/                # useImageProcessor
│   │   ├── services/             # imageEngine.ts, bgRemovalEngine.ts
│   │   ├── workers/              # image.worker.ts
│   │   └── types.ts              # ImageJobOptions, ImageFormat, ImagePreset
│   ├── videos/
│   │   ├── components/           # VideoSettingsPanel, EligibilityReportCard
│   │   ├── hooks/                # useVideoProcessor, useVideoEligibility
│   │   ├── services/             # videoEngine.ts, eligibilityAnalyzer.ts, videoBgService.ts
│   │   ├── workers/              # video.worker.ts
│   │   └── types.ts
│   ├── audio/
│   │   ├── components/           # AudioSettingsPanel, AudioEditSections, AudioStudioLoader
│   │   ├── hooks/                # useAudioStudio
│   │   ├── services/             # audioEngine.ts, ffmpegArgs.ts, waveform.ts
│   │   └── types.ts
│   ├── audio-extractor/
│   │   ├── components/           # VideoAudioExtractorStudio, VideoAudioSettingsPanel, VideoAudioExtractorLoader
│   │   ├── hooks/                # useAudioExtractor
│   │   └── types.ts
│   ├── frame-extractor/
│   │   ├── components/           # FrameExtractorStudio, FrameSettingsPanel, FrameViewportPreview, ExtractedFramesGallery
│   │   ├── hooks/                # useFrameExtractor.ts
│   │   ├── services/             # frameExtractorEngine.ts
│   │   └── types.ts
│   ├── sprite-sheet/
│   │   ├── components/           # SpriteSheetStudio, SpriteFrameTray, SpriteAnimationRangesPanel, SpriteSheetCanvasStage, SpriteSettingsPanel, AutoSpritePipelinePanel, AutoSpriteLiveProgress, SpriteSheetLoader
│   │   ├── hooks/                # useSpriteSheet.ts, useAutoSpriteSheet.ts
│   │   └── services/             # autoSpritePipeline.ts
│   └── batch-processing/
│       ├── components/           # UnifiedBatchWorkspace
│       ├── hooks/                # useBatchQueue
│       ├── services/             # batchOrchestrator.ts, engineRegistry.ts
│       └── types.ts
│
├── lib/                          # Domain-agnostic core infrastructure
│   ├── pipeline/                 # Composable PipelineStep chain & sequence runner
│   ├── audio/                    # audioEffects.ts (DSP), audioExtractor.ts, webAudioPreview.ts
│   ├── media/                    # Format registry, frameTransform.ts, imageEncoder.ts, spriteSheet.ts, size/FPS helpers
│   ├── archive/                  # fflate streaming ZIP service & filename sanitizer
│   ├── capabilities/             # WebGPU, WebGL2, WebCodecs, SharedArrayBuffer probe
│   ├── file-validation/          # Magic-byte reader, MIME/extension cross-check, safety limits
│   ├── workers/                  # Typed Worker client wrapper, pool/queue scheduler, AbortSignal bridge
│   └── utilities/                # Formatting (bytes, duration), URL lifecycle tracker, cn()
│
├── types/                        # Shared global contracts (MediaJob, JobStatus, EngineError, CapabilityProfile)
└── config/                       # Declarative limits, supported formats, default presets, CDN/asset paths
```

---

## 2. Structural Improvements Over Raw Baseline Proposal

1. **Added `components/ui/`:** Explicit home for `shadcn/ui` primitives separate from composed app components (`upload/`, `processing/`).
2. **Moved Worker Helpers to `lib/workers/` vs Feature Workers:** Keep reusable typed RPC/scheduler utilities in `lib/workers/` while keeping domain-specific worker entry points (`image.worker.ts`, `video.worker.ts`, `audio.worker.ts`) inside their `features/*/workers/` slices (or re-exported cleanly for bundler compatibility). Note: Next.js/Turbopack/Webpack worker bundling (`new URL('./image.worker.ts', import.meta.url)`) works cleanly when worker files are co-located with their service callers.
3. **Consolidated `batch-processing/services/engineRegistry.ts`:** Prevents `batch-processing` from duplicating conversion logic by dispatching generic `MediaJob` items to registered domain engines.

---

**Related:** [System Architecture](SYSTEM_ARCHITECTURE.md) | [Module Relationships](MODULE_RELATIONSHIPS.md) | [Worker Architecture](WORKER_ARCHITECTURE.md)
