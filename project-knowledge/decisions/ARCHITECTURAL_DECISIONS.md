# Architectural Decision Records (ADRs)

> Log structural, dependency, security, and cross-module decisions here **before** implementing them.

---

## ADR-001 — Strict Local-First Browser Execution (Zero Media Uploads)
- **Status:** Accepted (Phase 01)
- **Context:** Platform promises users private on-device processing for images, video, and audio.
- **Decision:** All media decoding, conversion, segmentation, trimming, and ZIP packaging execute strictly client-side in browser Web Workers / WebCodecs / WASM / WebGPU. No remote processing APIs or media upload endpoints may exist.
- **Consequences:** Processing capacity is bounded by client hardware; requires upfront capability detection, bounded concurrency, and pre-flight video eligibility analysis.

---

## ADR-002 — Domain-Specific Hybrid Engine Strategy (Not Monolithic FFmpeg-Only)
- **Status:** Accepted (Phase 01)
- **Context:** Bundling a ~30 MB FFmpeg.wasm core for simple image conversions hurts load speed and performance, while Canvas alone cannot reliably encode AVIF across browsers.
- **Decision:**
  - **Images:** Hybrid native Canvas/`OffscreenCanvas` + lazy-loaded `@jsquash/*` WASM codecs.
  - **Audio:** `@ffmpeg/ffmpeg` singleton worker + Web Audio API for waveform/preview.
  - **Video:** WebCodecs + `mediabunny` as primary hardware-accelerated path, with `@ffmpeg/ffmpeg` fallback for unsupported codecs/browsers.
- **Consequences:** Faster image tools, lower RAM for video, and clean adapter boundaries; requires capability probing per browser.

---

## ADR-003 — Streaming `fflate` Preferred Over `JSZip` for Batch Archives
- **Status:** Accepted (Phase 01)
- **Context:** Batch exporting dozens of images or large audio/video outputs with `JSZip` buffers whole archives in RAM and risks tab OOM crashes.
- **Decision:** Adopt `fflate` (MIT, ~3–10 KB, streaming ZIP, worker-compatible) as the sole ZIP library.
- **Consequences:** Significantly lower memory footprint and faster compression; must ensure CSP `worker-src` compatibility if using `fflate` async blob workers (or run inside a dedicated app worker).

---

## ADR-004 — Mandatory Off-Main-Thread Workers & Bounded Concurrency Queues
- **Status:** Accepted (Phase 01)
- **Context:** Unbounded parallel media processing freezes the UI thread and exhausts browser RAM/VRAM.
- **Decision:** All media transforms run in Web Workers behind a bounded queue scheduler (`concurrency = 1` for heavy video/AI/FFmpeg; `<= 4` for lightweight images) with transferable buffers and deterministic cancellation/cleanup.
- **Consequences:** Responsive UI and predictable memory ceiling; requires typed worker RPC contracts (`WorkerCommand` / `WorkerEvent`).

---

## ADR-005 — Copyleft License & Cross-Origin Isolation Gates Before Phase 03/04
- **Status:** Proposed / Pending Decision
- **Context:**
  - `@imgly/background-removal` is **AGPL-3.0** unless commercially licensed.
  - Default `@ffmpeg/core` includes **GPL** components (`libx264`).
  - Multi-threaded `@ffmpeg/core-mt` requires `SharedArrayBuffer` (`COOP: same-origin` + `COEP: require-corp`).
- **Decision Required Before Installation:**
  1. Confirm open-source AGPL/GPL vs. commercial/permissive (LGPL FFmpeg core + Apache-2.0 ONNX image segmentation) licensing model prior to Phase 03/04.
  2. Decide COOP/COEP header strategy and static asset self-hosting in Phase 02.

---

## ADR-006 — Video Background Removal: MediaPipe vs. Longpipe Spike
- **Status:** Proposed (Phase 05 Gate)
- **Context:** Both `longpipe` (MIT, WebGPU/WebGL2, `MediaStream`-oriented) and `@mediapipe/tasks-vision` (`ImageSegmenter`, Apache-2.0, WebGL2 GPU delegate) can segment foregrounds locally.
- **Decision:** Conduct a focused Phase 05 technical spike testing deterministic offline frame-by-frame processing + audio preservation before committing to either library.

---

## ADR-007 — Cross-Origin Isolation (`COOP`/`COEP`) & Self-Hosted Asset Policy
- **Status:** Accepted (Phase 02)
- **Context:** Multi-threaded WASM engines (`@ffmpeg/core-mt`, multi-threaded ONNX) require `SharedArrayBuffer`, which browsers gate behind `self.crossOriginIsolated === true`. Safari supports `COEP: require-corp` (since 15.2) but not `credentialless`.
- **Decision:** Configure `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on app routes in `next.config.ts`, use `next/font/google` (which self-hosts fonts at build time), and self-host any WASM/AI assets under `/public` (with `Cross-Origin-Resource-Policy: same-origin`) rather than relying on unisolated third-party CDNs.
- **Consequences:** Enables `SharedArrayBuffer` consistently across Chrome, Edge, Firefox, and Safari while reinforcing zero-external-tracking privacy. Any future external asset fetch must explicitly support CORP/CORS or be self-hosted.

---

## ADR-008 — Phase 02 Application & Test Stack Selection
- **Status:** Accepted (Phase 02)
- **Context:** Phase 02 establishes the Next.js shell, core `src/lib/` primitives (including streaming `fflate` ZIP archiving), and the automated verification harness.
- **Decision:**
  - **Runtime:** `next` (App Router), `react`, `react-dom`, `fflate` (MIT, streaming ZIP), `lucide-react` (MIT), `clsx`, `tailwind-merge`.
  - **Tooling & Testing:** `typescript` (strict), `tailwindcss` v4, `eslint`, `vitest`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` (for unit/component tests), and `@playwright/test` (for real-browser verification where Chromium is available).
- **Consequences:** Minimal, MIT/Apache-2.0-permissive footprint; zero media codec or AI model packages installed prematurely in Phase 02.

---

## ADR-009 — Phase 03 Image Processing & Permissive Background Removal Engine
- **Status:** Accepted (Phase 03)
- **Context:** Phase 03 requires reliable cross-browser PNG, JPEG, WebP, and AVIF conversion, resizing, compression, and on-device image background removal without AGPL-3.0 (`@imgly/background-removal`) or non-commercial (`briaai/RMBG-1.4`) licensing traps.
- **Decision:**
  1. **Conversion, Resize & Compression:** Use native `createImageBitmap` / `OffscreenCanvas` paired with lazy-loaded `@jsquash/*` WASM codecs (`@jsquash/avif`, `@jsquash/webp`, `@jsquash/jpeg`, `@jsquash/png`, `@jsquash/resize` — Apache-2.0) inside a dedicated Web Worker (`image.worker.ts`) with clean Canvas fallback if a WASM codec fails to load.
  2. **Background Removal:** Use `@huggingface/transformers` (Apache-2.0) with `Xenova/modnet` (Apache-2.0 permissive matting/segmentation model) preferring `webgpu` with `wasm` fallback inside a dedicated background-removal worker (`bgRemoval.worker.ts`), plus an explicit user notice before first runtime model download (~25 MB cached in browser). Note: `next.config.ts` uses `COEP: require-corp` — verify external model fetch CORP/CORS behavior or adjust `COEP` to `credentialless` / document proxy if Hugging Face redirects fail under strict `require-corp`.
- **Consequences:** 100% permissive Apache-2.0 / MIT dependency chain, reliable AVIF encoding across Chrome/Firefox/Safari, and zero UI thread blocking.

---

## ADR-010 — Next.js 16 Webpack Bundler for Web Workers & WASM/ONNX Modules
- **Status:** Accepted (Phase 03)
- **Context:** During Phase 03 build verification, Next.js 16's default Turbopack bundler stalled indefinitely while tracing `image.worker.ts` containing `@jsquash/*` Emscripten WASM modules and `@huggingface/transformers`.
- **Decision:** Use Next.js 16's supported `--webpack` mode in `package.json` (`next dev --webpack`, `next build --webpack`) paired with `sharp$: false` and `onnxruntime-node$: false` resolve aliases in `next.config.ts`.
- **Consequences:** Deterministic ~17s production compilation of worker chunks and WASM assets, zero build hangs, and clean future compatibility for Phase 04–05 worker engines (`@ffmpeg/ffmpeg`, `mediabunny`).

---

## ADR-011 — Phase 04 Audio Processing Engine (`@ffmpeg/ffmpeg` Self-Hosted Core + Web Audio Preview)
- **Status:** Accepted (Phase 04)
- **Context:** Phase 04 requires MP3 ↔ Opus, WAV ↔ MP3, WAV → FLAC, AAC/OGG conversions, configurable bitrate/sample-rate/channels, and precise audio trimming, while keeping all processing client-side under `COOP: same-origin` / `COEP: require-corp`.
- **Decision:**
  1. **Processing Engine:** Adopt `@ffmpeg/ffmpeg` + `@ffmpeg/util` (MIT) with self-hosted WASM cores copied into `public/ffmpeg/mt/` (`@ffmpeg/core-mt` when `crossOriginIsolated` + `SharedArrayBuffer` are active) and `public/ffmpeg/st/` (`@ffmpeg/core` single-thread fallback). Load cores lazily on first audio job via `toBlobURL` and enforce bounded concurrency = `1` with `ffmpeg.terminate()` hard-cancel support.
  2. **Waveform & Playback Preview:** Use native browser Web Audio API (`AudioContext.decodeAudioData` for lightweight visual waveform bars and duration inspection) paired with standard HTML5 `<audio>` preview over tracked `ObjectUrlRegistry` URLs.
  3. **License Note (`KI-04`):** Upstream prebuilt `@ffmpeg/core` / `@ffmpeg/core-mt` binaries carry **GPL-2.0-or-later**. Serving them from `public/ffmpeg/` keeps the engine swappable with a custom LGPL-only build without changing application code; GPL source-distribution obligations apply if distributing prebuilt `@ffmpeg/core` binaries publicly.
- **Consequences:** Zero external CDN runtime dependency, full format coverage (MP3, Opus, WAV, FLAC, AAC, OGG), and clean cancellation/termination semantics.

---

## ADR-012 — Phase 05 Video Conversion, Eligibility & Segmentation Architecture (`KI-06` Resolution)
- **Status:** Accepted (Phase 05)
- **Context:** Phase 05 requires video format conversion, compression, even-pixel resizing, FPS conversion, audio preservation, pre-flight eligibility analysis, and deterministic frame-by-frame video background removal. `KI-06` compared `longpipe` (MIT, `MediaStream` real-time pipeline) vs. `@mediapipe/tasks-vision` (`ImageSegmenter` with `RUNNING_MODE: "VIDEO"`, Apache-2.0).
- **Decision:**
  1. **Primary Video Pipeline:** Use `mediabunny` (MPL-2.0) + browser **WebCodecs** (`Conversion.init`, `Input`, `Output`, `Mp4OutputFormat`, `WebMOutputFormat`) for hardware-accelerated transcoding, resolution/FPS scaling, and audio track preservation/discarding.
  2. **Compatibility Fallback:** Fall back to self-hosted `@ffmpeg/ffmpeg` (`/ffmpeg/{mt,st}`) when WebCodecs is unavailable or `conversion.isValid === false` (e.g., browser lacking AAC/H.264 encoder or unsupported input codec).
  3. **Video Background Removal (`KI-06` Resolved):** Select `@mediapipe/tasks-vision` (`ImageSegmenter` in `"VIDEO"` mode with GPU delegate + CPU fallback) paired with `mediabunny` frame processing (`process` hook on `OffscreenCanvas` / `Canvas`) instead of `longpipe`, because offline file conversion requires deterministic per-frame timestamp processing (`segmentForVideo`) rather than real-time `MediaStream` frame-dropping. Self-host MediaPipe WASM runtime under `public/mediapipe/wasm/` and document the `storage.googleapis.com` `selfie_segmenter.tflite` model fetch.
  4. **Pre-Flight Eligibility Gate:** Inspect input tracks (`canDecode()`, width, height, duration, FPS, audio presence, GPU/WebCodecs readiness) before initializing segmentation, surfacing `eligible` / `warning` / `blocked` guidance.
- **Consequences:** Zero frame-drop artifacts in offline video background removal, hardware-accelerated MP4/WebM transcoding, and clean FFmpeg fallback for edge-case browsers/containers.

---

## ADR-013 — Client-Side Multi-Stage AI Background Removal Engine Architecture
- **Status:** Accepted (Background Removal Upgrade)
- **Context:** Browser verification in Phase 1 demonstrated that `Xenova/modnet` under ONNX Runtime WebGPU (`@huggingface/transformers@4.3.2` on Intel Gen-9) produces corrupted hollow-subject cutouts with bright halo rings (`200 KB` vs. `131 KB` under WASM), while failing on non-portrait objects (`sample-camera.webp`), lacking guided edge matting / color decontamination, and having no post-inference quality verification or fallback. Benchmark evaluation in Phase 2 (`BACKGROUND_REMOVAL_MODELS.md`) showed `onnx-community/BiRefNet_lite-ONNX` (`109.2–213.6 MB`) and `onnx-community/BEN2-ONNX` (`209 MB`) exceed interactive browser latency/cache quotas (`>45s` WebGPU timeouts, `130.9s` CPU, `QuotaExceededError`), whereas `onnx-community/ormbg-ONNX` (Apache-2.0, `fp16` `84.0 MB`) executes cleanly in `3.7–5.2s` at `1024x1024` on WebGPU across both portraits and products, and `Xenova/modnet` (Apache-2.0, `fp32` `24.7 MB`) executes reliably in `2.38s` on WASM for portraits.
- **Decision:** Replace the monolithic single-pipeline worker call in `image.worker.ts` with a dedicated, 100% client-side multi-stage subsystem under `src/features/images/background-removal/`:
  1. **Automatic Image Analysis & Model Router (`image-analyser.ts`, `model-router.ts`):** Inspects image dimensions, aspect ratio, border uniformity, foreground/background color separation, flat/illustration graphics characteristics, and device capabilities (`webGpu`, `deviceMemoryGb`, `hardwareConcurrency`) to select the optimal model + post-processing profile (`ormbg-ONNX` `fp16` WebGPU vs. `Xenova/modnet` `fp32` WASM vs. chroma-assisted segmentation). Zero model selectors are exposed in the UI.
  2. **Execution Provider Safety (`model-loader.ts`, `segmentation-engine.ts`):** Enforces explicit model-device compatibility (`Xenova/modnet` restricted to `wasm` EP unless verified; `ormbg-ONNX` uses `webgpu` `fp16` with automatic `wasm` fallback) and preprocesses EXIF-normalized RGB directly to raw normalized tensor inputs (`RawImage` / `AutoModel` / `AutoProcessor`) returning an independent `Float32Array` `0..1` foreground matte.
  3. **Uniform-Background Chroma Engine & Guided Matte Refinement (`chroma-key-engine.ts`, `matte-refinement.ts`, `compositor.ts`):** Combines perceptual color-distance border protection for solid/green-screen/studio backdrops, connected-component speckle cleanup, edge-preserving Fast Guided Filter alpha refinement (`0..1` continuous alpha + category-aware crisp vs. soft hair handling), controlled semi-transparent edge color decontamination, and strict `Original RGB + Refined Alpha` compositing.
  4. **Quality Gate & Bounded Retry (`quality-assessor.ts`, `background-removal-manager.ts`):** Evaluates interior solidity, hollow-subject/halo anomaly, border leakage, fragmentation, and empty/full coverage after inference, performing at most one automatic fallback retry and keeping the higher-scoring matte.
  5. **Dedicated Worker & Optional Manual Refinement (`background-removal.worker.ts`, `mask-editor.tsx`):** Isolates heavy neural segmentation and matte refinement into a dedicated worker with transferable `ArrayBuffer` messaging, stage-by-stage honest progress (`Analysing` -> `Loading AI model` -> `Removing background` -> `Refining edges` -> `Checking result`), and an optional lightweight keep/remove mask brush editor operating strictly on the stored alpha mask so Original RGB never degrades.
- **Consequences:** Eliminates the WebGPU halo/erasure bug permanently, supports general objects/products/illustrations/portraits cleanly under Apache-2.0/MIT licenses, preserves full-resolution Original RGB pixels, and keeps existing `/image-tools` conversion/resizing/ZIP and `/batch-converter` contracts backward-compatible.

---

## ADR-014 — Video Background Removal Rebuild: Foreground-First Ownership, Keyframe Tracking & VP9 Alpha Architecture
- **Status:** Accepted (Video Background Removal Rebuild)
- **Context:** Phase 1 diagnosis on `/video-tools` (`videoEngine.ts`) proved that using MediaPipe `selfie_segmenter.tflite` with `(maskBytes[i] ?? 0) !== 0` inverted foreground/background classifications (`0` = person/foreground vs. `255` = background) and completely failed on non-human objects (`apple-green.webm` erased the red apple to `#0f172a` while keeping the green screen intact), while lacking temporal tracking, foreground protection, soft edge matting, green despill, and worker offload.
- **Decision:**
  1. **Strict Module Boundaries (`src/lib/background-removal/` + `src/features/videos/background-removal/`):** Promote shared pure mask math (O(N) box blur, Fast Guided Filter, connected-component cleanup, pinhole fill), CHW tensor preprocessing, and lazy ONNX session caching into `src/lib/background-removal/` so both `images` and `videos` share one implementation cleanly without cross-feature imports (`MODULE_RELATIONSHIPS.md`).
  2. **Foreground-Ownership-First Dual Pipeline:**
     - **Mode A (AI Background Removal):** Keyframe general segmentation (`onnx-community/ormbg-ONNX` `fp16` WebGPU / `fp32` WASM, or `Xenova/modnet` WASM for human portraits) + adaptive motion-triggered keyframe refresh + `ObjectTracker` motion propagation + 3-zone Trimap `AlphaMattingEngine` + Guided/Temporal `EdgeRefinementEngine`.
     - **Mode B (Chroma Key Removal):** Establish AI + spatial `ForegroundDetector` ownership mask FIRST, track protected foreground regions across frames, and apply YCbCr chromaticity lighting-tolerant chroma removal strictly OUTSIDE protected foreground zones followed by boundary-only `ColorDespillEngine` (so green leaves/clothing inside a foreground object on a green screen are never erased).
  3. **Worker Offload & Honest Alpha Export:** Execute frame processing/encoding off the main thread in `videoBg.worker.ts` (with main-thread WebCodecs fallback if an engine restricts worker canvas/codecs), and restrict transparent video exports honestly to `webm`/`mkv` (`VP9` + `alpha: "keep"` via `mediabunny`).
- **Consequences:** Resolves the inverted/green-screen object loss bug permanently, stabilizes silhouettes temporally across frames, supports multi-object click selection and brush mask previews before full export, and keeps MP4/convert workflows intact.

---

## ADR-015 — Modular Client-Side Audio Editing Suite & Composable Video Audio Extractor Architecture
- **Status:** Accepted (Audio Suite Expansion + Video-to-Audio Extraction)
- **Context:** Audio Studio (`/audio-tools`) previously exposed only basic transcoding and start/end trimming (`-ss`/`-to`), and the platform had no dedicated workflow to inspect or extract audio tracks from video containers (with optional audio edits, cleanup, or multi-track composition). Empirical probing of the bundled `@ffmpeg/core-mt@0.12.10` WASM core confirmed native support for broadcast/editing filters (`loudnorm`, `dynaudnorm`, `acompressor`, `alimiter`, `afade`, `atempo`, `asetrate`, `areverse`, `equalizer`, `bass`, `treble`, `highpass`, `lowpass`, `afftdn`, `silenceremove`, `aecho`, `stereotools`, `atrim`, `concat`, `amix`), while `mediabunny@1.66.5` provides fast zero-WASM container audio track probing and Web Audio API supports zero-latency live EQ/Gain/Speed previewing.
- **Decision:**
  1. **Promote Shared Audio Fragments to `src/lib/audio/`:** Introduce `audioEffects.ts` (typed edit model, presets, FFmpeg `-af` / `-filter_complex` builders, `PipelineStep` wrappers), `audioExtractor.ts` (`mediabunny` video audio-track probe + stream-copy eligibility check), and `webAudioPreview.ts` (real-time Web Audio filter preview graph) inside `src/lib/audio/` so multiple feature slices can pair fragments cleanly without cross-feature private imports.
  2. **Hybrid Preview + Deterministic Export:** Pair live Web Audio API preview (for instant audible feedback on EQ, Gain, Rumble/Hiss cut, Compressor, and Speed) with `@ffmpeg/ffmpeg` WASM export for sample-accurate rendering (including filters Web Audio lacks cleanly, such as EBU R128 `loudnorm`, `afftdn` denoising, `silenceremove`, middle cut-out removal, pitch-preserving `atempo`, and multi-file `concat`/`amix`).
  3. **Composable Video Audio Extractor (`/audio-extractor`):** Build `/audio-extractor` by composing `probeVideoAudioTracks` (`mediabunny`) + optional zero-loss stream copy (`-c:a copy`) or the shared Audio Studio editor & `AudioProcessingEngine` fragments — rather than duplicating FFmpeg boilerplate.
- **Consequences:** Zero new heavy npm dependencies, seamless stream-copy OR edited extraction from MP4/WebM/MKV/MOV videos, 100% client-side execution, and reusable audio editing/extraction building blocks for future multi-feature workflows.

---

## ADR-016 — Client-Side Sprite Sheet Studio & RSC+Suspense Per-Route Chunk Isolation
- **Status:** Accepted (Sprite Sheet Studio & SSR Shells — Updated: standalone `/custom-studio` UI deferred/removed until user-guided multi-feature builder design)
- **Context:** Adding a rich Sprite Sheet Generator (matching `spritesheetgenerator.online/editor` capabilities: multi-image upload, frame swapping/reordering/bouncing/duplicating, auto/custom sheet & tile dimensions, transparent trimming, alignment, pixel-art nearest-neighbor scaling, live animated FPS preview, PNG/WebP/JPEG/AVIF + JSON Atlas + CSS + ZIP export) alongside our existing Image, Video, Audio, Frame Extractor, and Audio Extractor suites increases risk of heavy initial JS/WASM downloads if features are eagerly bundled together. Each route should render essential details immediately via Server Components and lazily fetch only its own JS/WASM chunks inside `<Suspense>`.
- **Decision:**
  1. **Shared Pure Sprite Sheet Core (`src/lib/media/spriteSheet.ts`):** Implement deterministic layout packing (`auto-grid`, `fixed-grid`, `exact-sheet-size`), alpha-trim bounding boxes (`detectOpaqueBounds`), alignment & fit geometry (`computeSpriteSheetLayout`), sheet rasterization, TexturePacker JSON / CSS generators, and `createSpriteSheetPackStep` (`PipelineStep`) reusing `encodeImageDataToFormat` and `createStreamingZip`.
  2. **Maximum Server-Side Rendering + `<Suspense>` Chunk Isolation:** Keep every App Router `page.tsx` under `src/app/` as a pure React Server Component exporting metadata and rendering immediate SSR shell headers, feature metadata, and structural `<Suspense>` fallback skeletons (`ToolRouteShell`), delegating heavy client interactive modules via `next/dynamic(..., { ssr: false })`.
- **Consequences:** Zero cross-feature bundle bloat across all 7 standalone studio routes, instant SSR first paint, and full client-side sprite sheet parity while keeping `src/lib/` composable `PipelineStep` abstractions ready for future user-guided multi-feature workflows.

---

## ADR-017 — Outline-Protected Background Color Removal, Fine-Detail / Text-on-Page Matte & Solid Foreground Core Locking
- **Status:** Accepted (Video & Image Background Removal Quality Upgrade)
- **Context:** Auditing `src/features/videos/background-removal/` and `src/features/images/background-removal/` identified four structural defects:
  1. **Semi-transparent / faded object interiors:** Trimap erosion + strict `>= 0.94`/`0.96` core checks caused interior body pixels with `0.72–0.93` confidence (or near textured edges) to blend down with Guided Filter/box blur instead of locking opaque at `alpha = 1.0`.
  2. **Tiny detail & text-on-page erasure:** Large erosion (`radius=2`), `removeSmallForegroundIslands` (`~737px` at 720p), blind `fillSmallInteriorHoles` (plugging letter counters inside `O`/`A`/`e`/`B`), `lumaWeight = 0.14` in `chromaKeyEngine` (causing dark ink on white paper to collapse in YCbCr distance), and routing slightly shaded pages to portrait `MODNet` destroyed fine strokes/letters on paper.
  3. **Trapped enclosed background pockets in Video WASM:** `computeBorderSalientFallbackMask` marked every border-unreachable region `1.0`, which `applyOwnershipProtectedChromaKey` (`owner >= 0.72`) then locked opaque even for genuine exposed background gaps or letter loops.
- **Decision:**
  1. **Shared Fine-Detail & Local Backdrop Engine (`src/lib/background-removal/maskMath.ts`):** Add `detectFineDetailBackdropScene` (perimeter background density + thin high-contrast stroke adjacency) and `computeAdaptiveBackdropExclusionMask` (coarse illumination-adaptive local backdrop surface + chromatic/luma stroke isolation + border-flood & contrast-verified interior pocket removal).
  2. **Outline-Protected Background Color Removal:** Extract perimeter/exterior background color clusters cleanly; adapt `lumaWeight` automatically (`~0.18` on saturated green/blue screens vs. `~0.95` on neutral paper/black/white backdrops); punch enclosed holes (`O`, `e`, arm-torso gaps) ONLY when they match exterior background colors AND strongly contrast with their surrounding foreground ring, while locking interior body regions matching backdrop colors strictly to `1.0`.
  3. **Solid Foreground Core Lock & Crisp Edge Band:** Lock `definiteFg >= 0.72` and confident interior pixels (`raw >= 0.88`) strictly to `alpha = 1.0`, restrict Guided Filter & feathering solely to the outer/hole boundary transition band, and replace blind video pinhole filling with color-aware pocket cleaning (`cleanInteriorPocketsColorAware`).
- **Consequences:** Solid foreground bodies stay 100% opaque (`255` alpha, zero washed-out/faded appearance), thin text/letters and enclosed counters (`O`/`A`/`e`/`B`/`i`/`j`) separate cleanly from shaded paper or colored backdrops, and interior body parts sharing a backdrop color remain protected.

---

## ADR-018 — Multi-Tone Object Preservation, Commercial-Safe General Matting (`ISNet-q8` / `BiRefNet-lite-512`), & Spill-Tolerant Chroma Protection
- **Status:** Accepted (Experimental Upgrade)
- **Context:** Multi-tone objects combining bright flat white surfaces (catching green bounce spill) with darker/gray bases—as well as non-human sprites cropped near frame edges—suffered partial erasure in `src/features/images/background-removal/` and `src/features/videos/background-removal/`. Root causes: (1) `chromaKeyEngine.ts` forced `lumaWeight = 0.14` on green/blue screens without a white/neutral spill purity guard, (2) `image-analyser.ts` rejected `green-screen`/`blue-screen` detection when cropped foreground touched `>28%` of perimeter (`borderInlierRatio < 0.72`), (3) `model-router.ts` routed non-portrait WASM scenes to human-portrait `Xenova/modnet`, (4) `chroma-key-engine.ts` (`fuseSegmentationWithChroma`) allowed low `ai < 0.48` scores to erase enclosed/non-background parts (`ck >= 0.99`), and (5) `matte-refinement.ts` RGB un-mixing darkened bright edge pixels.
- **Decision:**
  1. **Commercial-Safe General Object Segmentation (`onnxSessionLoader.ts` + `model-metadata.ts` + `tensorPreprocess.ts`):** Add `"imagenet"` normalization (`mean=[0.485,0.456,0.406]`, `std=[0.229,0.224,0.225]`) and `"q8"` quantized dtype support; register `isnet` (`onnx-community/ISNet-ONNX`, Apache-2.0, `1024×1024`, `q8` ~44 MB) as the non-portrait WASM fallback replacing portrait-only `MODNet` for general objects, alongside optional `birefnet-lite` (`studioludens/birefnet-lite-512`, MIT, `512×512`), while keeping `ormbg` (Apache-2.0, `1024×1024` `fp16`) as WebGPU primary. Exclude non-commercial `briaai/RMBG-*`.
  2. **Spill-Tolerant Green/Blue Screen Discrimination (`maskMath.ts`, `chromaKeyEngine.ts`, `chroma-key-engine.ts`):** Add shared `isConfirmedBackdropPixel` checks requiring genuine screen-hue purity (`G - max(R, B)` / `B - max(R, G)`) and rejecting bright white/neutral spill-tinted surfaces (`min(R, B)` high with low excess ratio). Preserve full luminance weighting on bright neutrals so white tops never merge into green screens.
  3. **Edge-Grazed Screen Recognition, Non-Bg Hard Protection & Clip Consensus (`image-analyser.ts`, `chroma-key-engine.ts`, `matte-refinement.ts`, `autoSpritePipeline.ts`):** Lower perimeter inlier threshold to `>= 0.22` when dominant cluster shows saturated screen purity (`>= 0.86`); propagate optional `backdropHint` from `autoSpritePipeline.ts` into `ImageProcessingEngine`; prevent `fuseSegmentationWithChroma` from letting low `ai` erase non-backdrop pixels (`ck >= 0.92 && !isBgPixel`); and apply luminance-safe green/blue channel despill along edges on chroma screens instead of dark RGB subtraction.
- **Consequences:** Multi-tone white + gray objects, edge-grazed sprites, and non-human objects remain intact at full `255` alpha on both green/solid screens and complex scenes under permissive MIT/Apache-2.0 licenses.

---

## ADR-019 — Optical Boundary Fringe Suppression, Multi-Tone Pocket Extraction & Per-Result Refine Workflow
- **Status:** Accepted
- **Context:** Two cutout artifacts remained in difficult images and extracted sprite frames: (1) semi-transparent background-colored borders (`0 < alpha < 0.75`) caused by `fuseSegmentationWithChroma` retaining `ai * 0.56` on confirmed `ck === 0` exterior pixels, un-choked Guided Filter halos on `general-balanced` / `chroma-assisted` profiles, and narrow `< 0.34` edge haze checks; (2) unremoved trapped interior background pockets when neural mask scores exceeded `0.62`, when surrounding multi-tone foreground borders skewed simple RGB mean comparison in `cleanInteriorPocketsColorAware`, or when `fuseSegmentationWithChroma` inflated `ck = 1.0` inside enclosed pockets. Users also requested a dedicated per-result **`Refine`** button upon selecting any final output across Image Background Removal, Auto Sprite Sheet Generation, and Manual/Bulk Sprite Sheet Generation.
- **Decision:**
  1. **Zero Exterior Bleed & Optical Fringe Suppression (`chroma-key-engine.ts`, `matte-refinement.ts`, `maskMath.ts`):** Zero verified border-connected exterior pixels (`ck === 0 && ai < 0.65`) directly in `fuseSegmentationWithChroma`; choke semi-transparent boundary pixels matching `exteriorPalette` or failing linear optical color-projection against nearby opaque foreground (`t_opt`) across `0.01 < alpha < 0.68` (expanded in `refineMode`); and clear confirmed enclosed backdrop pockets cleanly with pixel-wise foreground ring contrast fraction (`>= 55%` contrasting boundary pixels) so multi-tone rings do not mask trapped background cutouts.
  2. **Shared `refineMode` & Pre-Cutout Sprite Cleanup (`background-removal-manager.ts`, `model-router.ts`, `types.ts`):** Add optional `refineMode?: boolean` and `refinePass?: number` to `ImageJobOptions`. When triggered on opaque sources (Image Studio `job.source.file`, Auto Sprite `rawBlob`, or opaque manual sprite uploads), re-run deep segmentation (`isnet`/`ormbg` + chroma fusion + aggressive fringe choke & multi-threshold trapped-pocket removal). When triggered on pre-cutout transparent PNG/WebP uploads (`borderTransparentRatio >= 0.35`), extract fringe/pocket color directly from semi-transparent rim/interior pixels via `refinePreCutoutAlphaMask` without erasing existing exterior transparency.
  3. **Synchronized Per-Result `Refine` UX Across All 3 Studios:** Clicking any final result/frame across Image Studio (`ImageProcessingGallery` + Selected Result header), Auto Sprite Progress (`AutoSpriteLiveProgress`), Bulk/Manual Sprite Tray (`SpriteFrameTray`), or Live Sprite Sheet canvas (`SpriteSheetCanvasStage`) reveals a **`Refine`** action that refines that exact image/frame in-place via `ImageProcessingEngine` and synchronizes thumbnails, sprite sheet layout, and live size estimates immediately.
- **Consequences:** Eliminates colored semi-transparent boundary halos and trapped interior gaps out-of-the-box and provides targeted, non-destructive one-click deep refinement across images and sprite sheets.

---

## ADR-020 — Screen-Anchored Chromaticity Discrimination & Dynamic Original-Source Smart Restore
- **Status:** Accepted
- **Context:** Auditing sprite animation sequences of pastel/mint-green objects on saturated green screens (e.g., mint camper van frames `#16–#23`) revealed two flaws: (1) `isConfirmedBackdropColor` checked only relative channel excess (`g > max(r, b) * 1.15`) without anchoring to the sampled screen `(bgR, bgG, bgB)` normalized chromaticity or perceptual distance, causing mint-green object surfaces (`r ≈ 110, b ≈ 150`) to be treated as green-screen backdrop and erased whenever per-frame neural confidence dipped; (2) `refineCutoutWithBrushAndAutoScan` marked unbrushed opaque pixels matching `brushPalette` directly to `0.28`, risking fade outside enclosed pockets, while `CutoutRefinerModal` lacked access to the un-erased `originalBlob` and used only static geometric brush restoration.
- **Decision:**
  1. **Backdrop-Anchored Chroma Discrimination (`maskMath.ts`, `chroma-key-engine.ts`):** Anchor `isConfirmedBackdropColor` on green/blue screens directly against `(bgR, bgG, bgB)` normalized chromaticity distance (`chromaDist`), screen purity ratio, and perceptual distance (`toleranceDist`), and restrict `computeChromaKeyMask` distance relaxation strictly to genuine screen matches so pastel/mint/olive/teal subject surfaces remain foreground-protected across every frame.
  2. **Safe Candidate Pocket Inspection & `Smart Restore` (`maskMath.ts`, `CutoutRefinerModal.tsx`):** Isolate opaque `brushPalette` pocket probing to a temporary candidate mask committed only when `cleanInteriorPocketsColorAware` confirms enclosed contrasting cutouts; pass optional `originalBlob` alongside edited `sourceBlob` from `ImageStudio` and `SpriteSheetStudio` into `CutoutRefinerModal`; and implement `Smart Restore` (`smartRestoreFromOriginalWithBrush`) using backdrop-filtered seed clustering and local edge-aware region growing from the original image to recover brushed object parts plus adjacent missed tiny details cleanly.
- **Consequences:** Pastel/mint objects on green screens preserve 100% body integrity frame-to-frame without flickering cutouts, and users can recover missing object portions along with adjacent tiny details dynamically inside the refiner panel across Image, Auto Sprite Sheet, and Bulk Sprite Sheet studios.

---

## ADR-021 — Object-Shape-First Contour Locking, Exterior Screen-Halo Peel & Object-Aware Analyzing Background Brush
- **Status:** Accepted
- **Context:** Inspecting cutouts of glowing/shadowed green-screen subjects (`media_1796893220597_4ddee680.png`) exposed two issues introduced alongside pastel-object protection: (1) tight `chromaDist`/`bgGNorm` tolerances inside `isConfirmedBackdropColor` rejected bright headlight green flare (`[85, 250, 45]`) and dark under-tire screen shadow (`[10, 135, 25]`), blocking border flood-fill (`ck = 1.0`), after which `fuseSegmentationWithChroma` unconditionally boosted `!isBgColor && ck >= 0.99` pixels from low AI background confidence (`ai ≈ 0.05`) up to `0.96`, leaving a thick jagged neon-green collar around the object; (2) inside `CutoutRefinerModal`, the Remove Brush erased any pixel inside `bm >= 0.5` unconditionally instead of analyzing background vs. connected foreground object pixels first, risking accidental erasure of necessary object parts.
- **Decision:**
  1. **HSV-Hue & Channel-Dominance Screen Classifier + Shape-First Fusion (`maskMath.ts`, `chroma-key-engine.ts`, `matte-refinement.ts`):** Distinguish screen glow/shadow (`low minor channel ratio`, `screen hue`, `high excess purity`) from bright pastel mint/sage object paints (`elevated min(R, B) >= G * 0.42` + cyan/pastel saturation); never force `ai < 0.25` exterior pixels up to `0.96` in `fuseSegmentationWithChroma` — instead grow continuous non-screen object surfaces strictly from confident `ai >= 0.78` seeds across low color gradients (`determineObjectShapeAndOutline`), peel exterior-connected screen halo rings right up to the object boundary (`peelExteriorScreenHalo`), and run trapped interior pocket removal strictly inside the locked object silhouette.
  2. **Object-Aware Analyzing Background Brush (`maskMath.ts`, `CutoutRefinerModal.tsx`):** Default Remove Brush (`analyzeBeforeRemove = true`, labeled `Smart BG Brush`) samples exterior/rim/stroke backdrop clusters vs. immediately adjacent untouched solid foreground surfaces outside the stroke, removing targeted background/pocket/halo pixels and auto-cleaning matching trapped pockets while protecting connected matching object pixels that accidentally fall under the user's cursor; provide a secondary `Direct Erase` mode when explicit raw manual pixel deletion is desired.
- **Consequences:** Eliminates thick green glow/shadow collars while preserving pastel mint body panels and crisp outlines, extracts trapped enclosed interior pockets relative to the locked object boundary, and prevents accidental object erasure when brushing close to complex contours.







