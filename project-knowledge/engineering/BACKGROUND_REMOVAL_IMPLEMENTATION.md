# Client-Side Multi-Stage AI Background Removal Implementation

> **Status:** Implemented & Verified (Vitest + 112-Case Benchmark + Live Chromium WebGPU/WASM E2E)
> **Architecture ADR:** [ADR-013](../decisions/ARCHITECTURAL_DECISIONS.md) | **Model Evaluation:** [Background Removal Models](BACKGROUND_REMOVAL_MODELS.md)

---

## 1. Architecture Overview

The upgraded client-side background removal engine lives under `src/features/images/background-removal/` and operates 100% locally inside a dedicated Web Worker (`background-removal.worker.ts`) with zero user media uploads and zero manual model selection in the UI.

```text
  [Decoded EXIF-Normalized RGBA]
         │
         ▼
  1. image-analyser.ts      ── Border uniformity, backdrop type, fg/bg contrast, skin/flat heuristics
         │
         ▼
  2. model-router.ts        ── Selects (ormbg fp16 WebGPU | modnet fp32 WASM | ormbg WASM | chroma-only)
         │                     plus tailored MatteProfile + automatic fallback strategy
         ▼
  3. segmentation-engine.ts ── Aspect-preserving letterbox tensor (border mean fill) + ONNX inference
         │                     (MODNet WebGPU blocked by registry; WebGPU->WASM & CacheQuota safe loader)
         ▼
  4. chroma-key-engine.ts   ── Optional fusion with border-connected perceptual chroma mask
         │                     (white/black/green/blue interior highlight protection)
         ▼
  5. matte-refinement.ts    ── Island speckle removal, small pinhole healing, boundary-selective
         │                     Fast Guided Filter (full-res luma guidance), semi-transparent edge decontamination
         ▼
  6. quality-assessor.ts    ── Scores fgRatio, border leakage, hollow-interior/halo-ring anomalies;
         │                     bounded max-1 fallback retry if score < threshold
         ▼
  7. compositor.ts          ── Composites Original RGB (+ decontaminated fringe) + Refined Alpha [0..255]
         │                     and exports alphaMaskBuffer cleanly for optional MaskEditor tweaks
         ▼
  [mask-editor.tsx (Optional)] Keep / Remove brush on alphaUint8 only (Original RGB untouched)
```

---

## 2. Module Map (`src/features/images/background-removal/`)

| Module | Responsibility |
|---|---|
| `types/background-removal.ts` | Shared types for categories, providers, matte profiles, routing decisions, quality metrics, and diagnostics |
| `models/model-metadata.ts` | Declarative metadata for `ormbg` (`1024px`, `0..1`), `modnet` (`512px`, `[-1, 1]`, `webgpu` blocked), `chroma-only` |
| `models/model-registry.ts` | Provider compatibility lookup preventing unsafe model/device combinations |
| `models/model-loader.ts` | Lazy `@huggingface/transformers` session cache with WebGPU -> WASM fallback & `QuotaExceededError` recovery |
| `utils/image-preprocessing.ts` | Letterbox sizing (`computeLetterboxGeometry`), border-padded CHW tensor builder, sub-pixel unpadding |
| `utils/mask-processing.ts` | O(N) sliding box blur, Fast Guided Filter, BFS connected-component speckle cleanup & pinhole fill |
| `utils/resource-cleanup.ts` | Safe tensor/bitmap disposal helpers and scoped object URL tracking |
| `engine/image-analyser.ts` | `<5 ms` downsampled analysis of border color, uniformity, edge density, flat/cartoon ratio, skin tones |
| `engine/model-router.ts` | Hardware & category router selecting primary + fallback execution plans cleanly |
| `engine/segmentation-engine.ts` | Tensor preprocessing, inference, conditional logit `sigmoid`, unpadded `[0..1]` probability mask |
| `engine/chroma-key-engine.ts` | Redmean perceptual distance + border flood-fill highlight protection + AI fusion |
| `engine/matte-refinement.ts` | Speckle/hole cleanup, selective boundary guided filter, 3px edge color decontamination |
| `engine/quality-assessor.ts` | Hollow interior, halo ring, border leak, fragmentation, empty/full mask detection (`score 0..100`) |
| `engine/compositor.ts` | Strict `Original RGB + Refined Alpha` compositing and optional solid color flattening |
| `engine/background-removal-manager.ts` | Multi-stage orchestrator executing primary -> quality gate -> bounded single fallback retry |
| `workers/worker-messages.ts` | Typed command/event payload interfaces including transferable `alphaMaskBuffer` |
| `workers/background-removal.worker.ts` | Worker decoding (EXIF `from-image`), pipeline orchestration, resize (`lanczos3`), `@jsquash/*` encoding |
| `components/mask-editor.tsx` | Optional Keep/Remove brush canvas editor with brush size, `1x–3x` zoom, undo/redo, and reset |

---

## 3. Observed Verification & Phase 12 Benchmark Summary

- **Vitest (`npm test`):** `src/features/images/background-removal/background-removal.test.ts` (6 tests) validates blocked `modnet + webgpu` rule, hardware/portrait router decisions, letterbox/unpad roundtrip, white-on-white enclosed highlight protection, speckle/hole cleanup + 100% opaque Original RGB preservation, and hollow-interior halo-ring anomaly detection.
- **112-Case Multi-Category Benchmark (`16` categories x `7` variants):**
  - **Mean IoU:** `0.9837` | **Mean Dice:** `0.9911` | **Mean Alpha MAE:** `0.0047`
  - **Opaque Original RGB Preservation:** `100.00%`
  - **Quality Gate Pass Rate:** `112 / 112` (`100.0%`)
  - **Mean Post-Inference Refinement Time:** `21.86 ms / image`
  - *Observed Edge-Case Limitation:* Wide soft radial translucent gradients scored lower (`IoU 0.7986`, `MAE 0.0283`) than crisp/solid-core subjects (`IoU 0.9748–1.0000`) due to conservative perimeter spill tightening.
- **Live Edge/Chromium WebGPU End-to-End Verification:**
  - `sample-portrait.webp` (`1024x1024`): Eliminated the previous `200 KB` hollow-face + white-halo WebGPU bug; produced clean `130 KB (+22%)` WebP cutout (`center=[199,148,124,255]`, `upperCore=[239,204,182,255]`, `topLeftBg=[0,0,0,0]`, `rightBg=[0,0,0,0]`), `0` page errors, `Refine Edges` editor verified.
  - `sample-camera.webp` (`1200x896`): Preserved previously-erased metallic top viewfinder/dials (`upperCore=[178,182,186,255]`, `center=[86,91,94,255]`), `61.7 KB (+39%)`, `0` page errors, `Refine Edges` editor verified.

---

**Related:** [Background Removal Models](BACKGROUND_REMOVAL_MODELS.md) | [Worker Architecture](../architecture/WORKER_ARCHITECTURE.md) | [Testing Standards](TESTING_STANDARDS.md)
