# Changelog

All notable architectural, documentation, and application changes are recorded here.

---

## [Fixed Video Portion Selection, Multi-Batch Animations & JSON Frame Ranges] - 2026-12-07

### Added & Changed
- **Object-Safe Color-Agnostic Interior Pocket Removal (`maskMath.ts`, `matte-refinement.ts`, `chroma-key-engine.ts`):** Added `extractExteriorBgPalette` and `cleanInteriorPocketsColorAware` so enclosed interior background gaps (arm-torso loops, chair gaps) clear cleanly to `alpha = 0` across arbitrary background colors while foreground-matching pinholes stay protected; upgraded `fuseSegmentationWithChroma` to avoid inflating enclosed low-confidence background pockets and upgraded `decontaminateEdgeColors` with closed-form `C_fg` background un-mixing.
- **Strict Trailing-Number & Starting-Prefix Sprite Ordering (`src/lib/media/spriteSheet.ts`, `useSpriteSheet.ts`):** Updated `extractFilenameSerial` and `inferAnimationGroupName` to strip frame-extractor timestamp markers (`_0-00s`, `_1-00s`), dimensions, and version suffixes while preserving starting prefix numbers (`clip1_` vs `clip2_`), ordering each animation group strictly by the number at the end of its filename without scrambling across `1.00s+` boundaries. Synced `framesRef` across `importBlobs`, `upsertFrameBlob`, and `sortFramesBySerial` to eliminate progressive streaming races.
- **Fixed Video Portion Selector in Auto Sprite Sheet (`VideoCropPreview.tsx`, `AutoSpritePipelinePanel.tsx`, `useAutoSpriteSheet.ts`):** Added visual timeline portion bar, `Mark Start` / `Mark End` / `Full Video` buttons right below the video scrubber, a `Fixed Duration Portion Window` mode (`0.5s`, `1.0s`, `1.5s`, `2.0s`, custom seconds + playhead anchor & start slider), and `Append Clip to Sheet` support so specific video segments extract cleanly into named animation clips.
- **Multi-Batch Animation Grouping & Row Alignment (`src/lib/media/spriteSheet.ts`, `useSpriteSheet.ts`, `SpriteSettingsPanel.tsx`, `SpriteFrameTray.tsx`):** Added `inferAnimationGroupName`, `sortItemsByBatchAndSerial` (preventing cross-animation interleaving across batches like `namesA 1–24` and `namesB 1–40`), `alignAnimationsToNewRows` ("Start Each Clip on New Row"), batch clip naming/appending controls, and per-tile animation batch badges.
- **Editable JSON Animation Ranges & Preview Loop (`SpriteAnimationRangesPanel.tsx`, `SpriteSheetCanvasStage.tsx`):** Extended `generateSpriteAtlasJson` with full `animations` metadata (`startFrame`, `endFrame`, `firstFrame`, `lastFrame`, `frameCount`, `rowStart`, `rowEnd`, `fps`, `frameKeys`), interactive range editing, live JSON preview + copy, and clip-isolated FPS loop playback.

---

## [Brand Name (Help me EDIT), Icon & Favicon Suite + Sprite Sheet Clean Header] - 2026-12-07

### Added & Changed
- **Comprehensive SEO & Metadata Suite (`src/config/seo.ts`, `src/app/sitemap.ts`, `src/app/robots.ts`, `SeoStructuredData.tsx`):** Added keyword-researched route `Metadata` (`canonical`, OpenGraph with `1200×630` `/brand/og-cover.png`, `twitter: summary_large_image`, `keywords`, `robots`), XML sitemap, `robots.txt`, and server-rendered Schema.org JSON-LD (`SoftwareApplication`/`WebApplication`, `BreadcrumbList`, `FAQPage`) plus native FAQ accordions across all 8 routes (`/` and all 7 studios).
- **App Rebranding to `Help me EDIT`:** Updated header branding (`AppHeader.tsx`, `BrandLogo.tsx`), page metadata titles (`layout.tsx`, `audio-extractor`, `frame-extractor`, `sprite-sheet`), web manifest (`src/app/manifest.ts`), sprite sheet atlas metadata (`spriteSheet.ts`), and Playwright E2E checks to **Help me EDIT**.
- **Brand Icon & Multi-Size Favicon Variations:** Generated tight-cropped transparent marks (`public/brand/logo-mark.png`, `logo-mark-512.png`, dark-surface `logo-mark-dark.png`), PWA icons (`public/brand/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`), Apple touch icon (`src/app/apple-icon.png`), Next.js app icon (`src/app/icon.png`), multi-resolution `src/app/favicon.ico` (`16×16`, `32×32`, `48×48`), and `src/app/manifest.ts` from the custom filmstrip-and-wand emblem. Replaced the header `Layers` icon in `AppHeader.tsx` with `BrandLogo.tsx` and wired explicit metadata icon links in `src/app/layout.tsx`.
- **Sprite Sheet Direct Header (`src/app/sprite-sheet/page.tsx`, `src/components/shared/ToolRouteShell.tsx`):** Added `showShellCard?: boolean` on `ToolRouteShell` and set `showShellCard={false}` on `/sprite-sheet` to remove the redundant top description card while preserving RSC `<Suspense>` streaming.

---

## [Auto Sprite Sheet Generator & Edge-Grazing Backdrop Recovery] - 2026-12-07

### Added
- **Shared Video Crop Preview (`src/components/media/VideoCropPreview.tsx`):** Extracted reusable transport controls (`Play`, `-1/+1 Frame` steppers) and pointer-draggable aspect crop overlay from `FrameViewportPreview.tsx`.
- **Auto Sprite Sheet Generator (`src/features/sprite-sheet/`):** Added `autoSpritePipeline.ts` (`DEFAULT_AUTO_SPRITE_CONFIG` defaulting to `Square 1:1` crop + `removeBackground: true`, `formatUniformSpriteFrameName` `<prefix>_0001_0-00s.png`, streaming `runAutoSpritePipeline` with per-frame extraction/BG-removal progress + live sheet syncing), `useAutoSpriteSheet.ts`, `importBlobs` / `upsertFrameBlob` in `useSpriteSheet.ts`, `AutoSpritePipelinePanel.tsx`, `AutoSpriteLiveProgress.tsx` (3-stage live stepper + per-frame progress card grid), and integrated tab switching inside `SpriteSheetStudio.tsx` (`/sprite-sheet`).
- **Modal Perimeter Cluster Backdrop Recovery (`src/features/images/background-removal/`):** Added `borderInlierRatio` and `borderInlierUniformity` to `analyseImageCharacteristics` (`image-analyser.ts`) and `chroma-only` offline fallback (`background-removal-manager.ts`) so cropped sprite frames where a foreground subject touches one border edge still recover the true uniform backdrop color cleanly.
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (16 files, 77 tests), `npm run build`, and all 11 Playwright Chromium E2E specs (`tests/e2e/platform.spec.ts`) verified passing.

---

## [Sprite Sheet Filename Serial Auto-Ordering] - 2026-12-07

### Added
- Added `extractFilenameSerial` and `sortItemsByFilenameSerial` in `src/lib/media/spriteSheet.ts`, integrated into `useSpriteSheet.ts` bulk image uploads and `SpriteFrameTray.tsx` (`Sort Serial` action + `Auto-arranged N frames by filename serial` indicator). Detects numeric serials across varied filename text (`03`, `30`, `042`, `50`, `0102`) while preserving exact import order when filenames contain no serial numbers.
- Verified with 4 new unit tests (`75` total Vitest tests) and extended Playwright E2E Test 10 on `/sprite-sheet`.

---

## [Removed Custom Feature Option (/custom-studio)] - 2026-12-07

### Removed
- Removed `/custom-studio`, `src/features/custom-studio/`, `card-custom-studio.webp`, mega-menu/footer links, and temporary cross-component prop hooks per user request (`custom-studio` deferred until step-by-step guided design), while preserving all modular `src/lib/` composable primitives (`pipelineComposer.ts`, `spriteSheet.ts`, `frameTransform.ts`, `imageEncoder.ts`, `audio/*`) and `<ToolRouteShell>` RSC+Suspense shells across the 7 studio routes.

---

## [Sprite Sheet Generator, RSC+Suspense Isolation & Custom Multi-Feature Studio] - 2026-12-07

### Added
- **Sprite Sheet Core & Studio (`src/lib/media/spriteSheet.ts`, `src/features/sprite-sheet/`, `/sprite-sheet`):** Implemented pure sprite layout solver (`auto-grid`, `fixed-grid`, `exact-sheet-size`), alpha-trim bounds detection (`detectOpaqueBounds`), 9-point alignment, fit modes (`contain`, `cover`, `center`, `stretch`), pixel-art crisp toggle, live canvas grid & animation FPS player, tile drag/click swapping, reverse/bounce/shift sequence actions, and PNG/WebP/JPEG/AVIF + JSON Atlas + CSS + ZIP export (`card-sprite-sheet.webp`).
- **SSR First-Paint Shells & Lazy Suspense Boundaries (`src/components/shared/ToolRouteShell.tsx`):** Converted all studio route pages (`/image-tools`, `/audio-tools`, `/audio-extractor`, `/video-tools`, `/frame-extractor`, `/sprite-sheet`, `/batch-converter`, `/custom-studio`) to React Server Component shells wrapping dynamic chunks inside `<Suspense>`.
- **Modular Custom Studio (`/custom-studio`, `src/features/custom-studio/`):** Added on-demand per-module dynamic importer & cross-module handoff (`Video Frame Extractor -> Sprite Sheet`) with `card-custom-studio.webp` completing an 8-card (`4×2`) landing hub.
- **Responsive Tools Mega Menu (`ToolSwitcher.tsx`, `AppHeader.tsx`):** Replaced the scrollable multi-link header strip with a categorized hover-triggered Desktop Tools Mega Menu (`DesktopToolsNav`) and tap-triggered Mobile Drawer (`MobileToolsDrawer`) eliminating horizontal navigation overflow across breakpoints.
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (16 files, 71 tests), `npm run build`, and all 11 Playwright Chromium E2E tests (`platform.spec.ts`) verified passing.

---

## [Modular Client-Side Audio Editing Suite & Video Audio Extractor] - 2026-12-07

### Added
- **Client-Side Audio Research & ADR-015 (`AUDIO_EDITING_AND_EXTRACTION_RESEARCH.md`):** Audited compiled WASM filters inside `@ffmpeg/core-mt@0.12.10`, Web Audio API live filtering, and `mediabunny@1.66.5` audio track demuxing.
- **Composable Audio Infrastructure (`src/lib/audio/`):** Added `audioEffects.ts` (`AudioEditPipelineConfig`, 5 quick studio presets, deterministic `-af` / `-filter_complex` cut-out & join/mix builders, `PipelineStep` adapter), `audioExtractor.ts` (`probeVideoAudioTracks`, `assessAudioStreamCopy`), and `webAudioPreview.ts` (`WebAudioLivePreviewController`).
- **Audio Studio Upgrade (`/audio-tools`):** Added reusable `AudioEditSections.tsx`, interactive live Web Audio FX preview & cut-out waveform highlights in `AudioPreviewPlayer.tsx`, sequential track joining (`concat`) & simultaneous mixing (`amix`), middle cut-out removal, EBU R128 loudness normalization, spectral denoise, silence trimming, speed/pitch shifting, reverse, 3-band EQ, stereo width, and echo/reverb. Also hardened `@ffmpeg/core-mt` `libopus` encoding via lossless `pcm_s16le` staging + `24000 Hz` guard to avoid upstream `48000 Hz` WASM `memory access out of bounds` panics.
- **Video Audio Extractor (`/audio-extractor`):** Built `src/features/audio-extractor/` and `public/images/card-audio-extractor.webp` by composing `probeVideoAudioTracks` + `AudioEditSections` + `AudioProcessingEngine`, completing a symmetrical 3×2 Studio card layout on `/`.
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (15 files, 66 tests), `npm run build`, and all 9 Playwright Chromium specs (`platform.spec.ts`) verified passing.

---

## [Video Frame Extractor & Composable Pipeline Architecture] - 2026-12-07

### Added
- **Composable Cross-Feature Primitives (`src/lib/`):** Added `pipelineComposer.ts` (`PipelineStep`, `chainPipelineSteps`, `runComposableStepSequence`), `frameTransform.ts` (`FRAME_ASPECT_PRESETS`, `computeFrameGeometry`, `renderTransformedFrameToImageData`, `createFrameCropTransformStep`), and `imageEncoder.ts` (`encodeImageDataToFormat`, `createImageEncodePipelineStep`) so multi-feature workflows can chain standalone transforms cleanly.
- **Video Frame Extractor (`src/features/frame-extractor/`, `/frame-extractor`):** Added `frameExtractorEngine.ts`, `useFrameExtractor.ts`, `FrameExtractorStudio.tsx`, `FrameSettingsPanel.tsx`, `FrameViewportPreview.tsx`, `ExtractedFramesGallery.tsx`, `FrameExtractorLoader.tsx`, and optimized homepage card visual `public/images/card-frame-extractor.webp`.
- **Verification:** `npm run typecheck`, `npm run lint`, `npm test` (14 files, 59 tests), `npm run build`, and all 7 Playwright Chromium specs (`platform.spec.ts`) verified passing.

---

## [Image Studio Bulk Preview & Collapsible Results Grid] - 2026-12-07

### Added
- Created `ImageProcessingGallery.tsx` (`src/features/images/components/ImageProcessingGallery.tsx`) replacing plain text-only queue rows inside `/image-tools` with two responsive collapsible preview grids:
  - **Upload & Processing Queue:** Responsive 2/3/4-column thumbnail grid showing each uploaded image with a bottom dark gradient scrim rendering filename, status/size, percentage counter, and live progress bar directly over the preview.
  - **Processed Results:** Collapsible checkerboard-backed results grid below the queue displaying every completed conversion/cutout preview with bottom gradient metadata, delta badge, click-to-inspect selection, and individual Download button.

---

## [Video Background Removal Rebuild] - 2026-12-07

### Added & Fixed
- **Phase 1 Audit (`VIDEO_BACKGROUND_REMOVAL_ARCHITECTURE.md`, `ADR-014`):** Reproduced the `/video-tools` green-screen apple bug (`apple-green.webm`: MediaPipe `selfie_segmenter` `categoryMask !== 0` inverted foreground/background & failed on non-human objects).
- **Shared Core (`src/lib/background-removal/`):** Promoted reusable `maskMath.ts`, `tensorPreprocess.ts`, and `onnxSessionLoader.ts` cleanly to `src/lib/` to share between image and video studios with zero duplication or cross-feature boundary violations.
- **12-Module Video BG Removal Architecture (`src/features/videos/background-removal/`):** Implemented `videoAnalyzer.ts`, `backgroundDetector.ts`, `foregroundDetector.ts`, `segmentationEngine.ts`, `objectTracker.ts`, `chromaKeyEngine.ts`, `alphaMattingEngine.ts`, `edgeRefinementEngine.ts`, `colorDespillEngine.ts`, `videoFrameProcessor.ts`, `videoReconstructionEngine.ts`, `videoExportEngine.ts`, `videoBg.worker.ts`, and `VideoBgMaskStudio.tsx` with scene analysis, AI vs foreground-protected Chroma Key, multi-object selection, brush mask overrides, `Processed`/`Original`/`Mask` preview, and WebM VP9 alpha export.
- **Tests:** Added `videoBgRemoval.test.ts` (Tests 1–10 invariants) and extended `tests/e2e/platform.spec.ts` with `apple-green-e2e.webm` -> `apple-green-e2e-cutout.webm` transparent alpha & re-import verification.

---

## [Multi-Stage AI Background Removal Engine Upgrade] - 2026-12-07

### Added & Fixed
- **Root-Cause Investigation & Model Benchmarking (`BACKGROUND_REMOVAL_MODELS.md`):** Reproduced the `Xenova/modnet` WebGPU halo/hollow-interior corruption on Intel Gen-9 WebGPU (`200 KB` distorted vs `131 KB` clean WASM) and benchmarked `ormbg-ONNX`, `BiRefNet_lite-ONNX`, `BEN2-ONNX`, and `Xenova/modnet` in live Edge/Chromium WebGPU/WASM and Node CPU.
- **Modular Multi-Stage Subsystem (`src/features/images/background-removal/`):** Implemented automatic image analysis (`image-analyser.ts`), zero-UI model router (`model-router.ts`), compatibility registry enforcing `modnet` WASM-only (`model-metadata.ts`, `model-registry.ts`, `model-loader.ts`), aspect-preserved CHW tensor preprocessing (`image-preprocessing.ts`), segmentation engine (`segmentation-engine.ts`), perceptual uniform-backdrop chroma engine with enclosed-highlight protection (`chroma-key-engine.ts`), Fast Guided Filter + speckle/pinhole cleanup + 3px edge decontamination (`matte-refinement.ts`, `mask-processing.ts`), quality gate & single-retry fallback (`quality-assessor.ts`, `background-removal-manager.ts`), `Original RGB + Refined Alpha` compositor (`compositor.ts`), dedicated worker (`background-removal.worker.ts`), and optional `MaskEditor` (`mask-editor.tsx`).
- **Tests & Documentation:** Added `background-removal.test.ts` (6 tests), extended `tests/e2e/platform.spec.ts` with `MaskEditor` verification, logged `ADR-013`, added `BACKGROUND_REMOVAL_MODELS.md` and `BACKGROUND_REMOVAL_IMPLEMENTATION.md`, and logged `KI-11`.

---

## [Verification & E2E Hardening] - 2026-12-07

### Added & Fixed
- Added unit tests for Phase 03–06 modules (`dimensions.test.ts`, `ffmpegArgs.test.ts`, `videoGeometry.test.ts`, `engineRegistry.test.ts`) and Playwright real-browser E2E suite (`tests/e2e/platform.spec.ts`).
- Self-hosted `@ffmpeg/ffmpeg` module worker at `public/ffmpeg/ffmpeg-worker.js` and configured HTTP-origin `classWorkerURL` in `audioEngine.ts` and `videoEngine.ts` after Playwright caught Webpack rewriting relative `import.meta.url` to `file:///D:/...`.
- Improved `image.worker.ts` `CORRUPTED_MEDIA` error normalization for malformed image payloads.

### Verified
- `npm test` (`vitest run`): 11 test files, 37 tests passed.
- `npm run test:e2e` (`playwright test` on Chromium): All 5 E2E tests passed (`/` responsive + WebP + COOP/COEP, `/image-tools` AVIF + `Xenova/modnet` BG removal + ZIP, `/audio-tools` WAV trim + MP3 via FFmpeg.wasm, `/video-tools` eligibility + WebM->MP4 + MediaPipe BG removal, and `/batch-converter` mixed ZIP).

---

## [Phase 06 — Unified Batch Converter & Resource Hardening] - 2026-12-07

### Added
- Implemented `src/features/batch-processing/` (`types.ts`, `engineRegistry.ts`, `useBatchStudio.ts`, `BatchSettingsPanel.tsx`, `UnifiedBatchStudio.tsx`, `UnifiedBatchStudioLoader.tsx`) and wired `/batch-converter` for mixed image, audio, and video queues with filter tabs, bounded per-domain execution, and streaming `fflate` ZIP export.
- Audited resource cleanup (`segResult.close()` disposal in MediaPipe video segmentation callback) and unified active studio badges across `/` and `src/config/tools.ts`.

### Verified (Static & Server)
- `npm run typecheck`, `npm run lint`, `npm run build` (`next build --webpack`), and 5-route `next start` HTTP 200 / `COOP` / `COEP` probes passed. Automated & browser runtime tests remain frozen per User Testing Freeze.

---

## [Phase 05 — Video Tools] - 2026-12-07

### Added
- Installed `mediabunny` (MPL-2.0) and `@mediapipe/tasks-vision` (Apache-2.0) per ADR-012 (`KI-06` resolved) and self-hosted MediaPipe WASM binaries under `public/mediapipe/wasm/` (excluded from ESLint via `eslint.config.mjs`).
- Implemented `src/features/videos/` (`types.ts`, `videoGeometry.ts`, `eligibilityAnalyzer.ts`, `videoEngine.ts`, `useVideoStudio.ts`, `VideoEligibilityCard.tsx`, `VideoSettingsPanel.tsx`, `VideoStudio.tsx`, `VideoStudioLoader.tsx`), `VideoPreviewPlayer.tsx`, and `/video-tools`.
- Added WebCodecs + `mediabunny` MP4/WebM/MKV/MOV transcoding, even-pixel resizing, FPS conversion, audio preservation/mute, pre-flight video eligibility analysis, MediaPipe frame-by-frame video background removal (`solid`, `blur`, `transparent` WebM VP9), FFmpeg.wasm fallback, and batch ZIP export.

### Verified (Static & Server)
- `npm run typecheck`, `npm run lint`, `npm run build` (`next build --webpack`), and `next start` HTTP 200 checks for `/video-tools` and `/mediapipe/wasm/*` passed. Automated & browser runtime tests were not run due to active User Testing Freeze.

---

## [Phase 04 — Audio Tools] - 2026-12-07

### Added
- Installed `@ffmpeg/ffmpeg`, `@ffmpeg/util`, `@ffmpeg/core`, and `@ffmpeg/core-mt` per ADR-011 and self-hosted ESM WASM cores under `public/ffmpeg/st/` and `public/ffmpeg/mt/` (excluded vendored glue JS from ESLint via `eslint.config.mjs`).
- Implemented `src/features/audio/` (`types.ts`, `ffmpegArgs.ts`, `waveform.ts`, `audioEngine.ts`, `useAudioStudio.ts`, `AudioSettingsPanel.tsx`, `AudioStudio.tsx`, `AudioStudioLoader.tsx`), `AudioPreviewPlayer.tsx`, and `/audio-tools`.
- Added MP3 ↔ Opus, WAV ↔ MP3, WAV → FLAC, AAC (`.m4a`), and OGG Vorbis conversions, bitrate/sample-rate/channel controls, start/end trimming, waveform visualization, hard-cancel termination, and batch ZIP export.

### Verified (Static & Server)
- `npm run typecheck`, `npm run lint`, `npm run build` (`next build --webpack`), and `next start` HTTP 200 checks for `/audio-tools` and `/ffmpeg/*` assets passed. Automated & browser runtime tests were not run due to active User Testing Freeze.

---

## [Phase 03 — Image Tools & Visual Asset Optimization] - 2026-12-07

### Added
- Installed `@jsquash/avif`, `@jsquash/webp`, `@jsquash/jpeg`, `@jsquash/png`, `@jsquash/resize`, and `@huggingface/transformers` (Apache-2.0) per ADR-009.
- Implemented `src/features/images/` (`types.ts`, `dimensions.ts`, `image.worker.ts`, `imageEngine.ts`, `useImageStudio.ts`, `ImageSettingsPanel.tsx`, `ImageStudio.tsx`, `ImageStudioLoader.tsx`) and `ImageComparisonSlider.tsx` + UI primitives (`Input`, `Label`, `Select`, `Slider`, `Switch`).
- Generated and WebP-optimized 6 self-hosted visual assets under `public/images/*.webp` (~260 KB total vs ~3.37 MB raw JPEG) and upgraded `/` with a 2-column hero squircle, uniform 16:9 studio card banners, and context-matched portrait arch & product squircle previews.
- Updated `package.json` (`--webpack`) and `next.config.ts` (`sharp` / `onnxruntime-node` aliases) per ADR-010; recorded active User Testing Freeze across `AGENTS.md`, `CENTRAL_MEMORY.md`, `TESTING_STANDARDS.md`, and `testing-quality/SKILL.md`.

### Verified (Static & Server)
- `npm run typecheck`, `npm run lint`, `npm run build` (`next build --webpack`), and `next start` HTTP 200 / `image/webp` checks passed. Automated & browser runtime tests were not run due to active User Testing Freeze.

---

## [Phase 02 — Application Foundation] - 2026-12-06

### Added
- Initialized Next.js `16.5.0` (App Router), React `19.3.1`, TypeScript (`^6.0.3`, strict + `noUncheckedIndexedAccess`), Tailwind CSS v4 (`@theme inline`), ESLint flat config, and Vitest + Testing Library (`jsdom`).
- Configured security & cross-origin isolation headers (`COOP: same-origin`, `COEP: require-corp`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`) in `next.config.ts` (ADR-007).
- Implemented core `src/lib/` modules: magic-byte validation (`magicBytes.ts`), device capability probe (`probeCapabilities.ts`), bounded queue scheduler (`boundedQueue.ts`), typed worker client (`workerClient.ts`), streaming `fflate` ZIP exporter + filename sanitizer (`zipExporter.ts`, `sanitizeFilename.ts`), and `ObjectUrlRegistry` + formatters.
- Built responsive shell (`AppHeader`, `ToolSwitcher`, `AppFooter`, `ThemeToggle`, `PrivacyBadge`), UI primitives (`Button`, `Badge`, `Card`, `Progress`, `Alert`), shared upload/queue components (`MediaDropzone`, `ValidationErrorBanner`, `QueueList`, `QueueItemCard`, `BatchSummaryBar`, `ToolErrorBoundary`, `CapabilityNotice`), and 5 App Router pages (`/`, `/image-tools`, `/audio-tools`, `/video-tools`, `/batch-converter`).

### Verified
- `npm run typecheck`, `npm run lint`, `npm test` (7 files, 21 tests), `npm run build`, and production HTTP/header checks across all 5 routes passed.

---

## [Phase 01 — Foundation] - 2026-12-06

### Added
- Root agent instruction manual ([AGENTS.md](../../AGENTS.md)).
- Skills discovery guide ([.agents/skills/README.md](../../.agents/skills/README.md)) and 8 specialized domain skills (`nextjs-frontend`, `software-architecture`, `ui-ux-engineering`, `media-processing`, `security-data-safety`, `performance-optimization`, `testing-quality`, `development-workflow`).
- Central AI Memory System under `project-knowledge/`:
  - Index: `CENTRAL_MEMORY.md`
  - Product: `PRODUCT_VISION.md`, `FEATURES.md`, `USER_FLOWS.md`, `PRODUCT_DECISIONS.md`
  - Architecture: `SYSTEM_ARCHITECTURE.md`, `FOLDER_STRUCTURE.md`, `MODULE_RELATIONSHIPS.md`, `DATA_FLOW.md`, `WORKER_ARCHITECTURE.md`, `TECH_STACK.md`
  - Development: `PROJECT_ASSESSMENT.md`, `DEVELOPMENT_STATUS.md`, `IMPLEMENTATION_PLAN.md`, `COMPLETED_FEATURES.md`, `KNOWN_ISSUES.md`, `NEXT_TASKS.md`
  - Design: `DESIGN_SYSTEM.md`, `UI_UX_GUIDELINES.md`, `COMPONENT_INVENTORY.md`, `REFERENCE_ANALYSIS.md`
  - Engineering: `SECURITY_STANDARDS.md`, `PERFORMANCE_STANDARDS.md`, `MEDIA_PROCESSING_STANDARDS.md`, `TESTING_STANDARDS.md`, `CODING_CONVENTIONS.md`
  - Decisions: `ARCHITECTURAL_DECISIONS.md`, `CHANGELOG.md`

### Notes
- Per Phase 01 scope, no Next.js application code or npm dependencies were initialized.
