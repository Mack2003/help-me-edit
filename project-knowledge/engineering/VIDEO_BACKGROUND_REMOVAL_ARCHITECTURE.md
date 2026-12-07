# Video Background Removal — Phase 1 Technical Audit & Rebuild Architecture

> **Status:** Active Technical Specification (Phase 1 Audit Complete -> Phase 2–10 Rebuild)
> **Architecture ADR:** [ADR-014](../decisions/ARCHITECTURAL_DECISIONS.md)

---

## 1. Phase 1 Audit of Previous Implementation

Inspecting `src/features/videos/` (`videoEngine.ts`, `eligibilityAnalyzer.ts`, `useVideoStudio.ts`, `VideoStudio.tsx`, `VideoSettingsPanel.tsx`, `VideoPreviewPlayer.tsx`) and reproducing the failure in live Chromium against a synthetic green-screen video containing an animated red apple with green leaves revealed five architectural root causes:

1. **Inverted Category Mask + Human-Only Model (`videoEngine.ts` lines 219–322):**
   - Previous code loaded MediaPipe `selfie_segmenter.tflite` (`outputCategoryMask: true`) and checked:
     ```ts
     const isForeground = (maskBytes[i] ?? 0) !== 0;
     ```
   - In MediaPipe's `selfie_segmenter` category mask, index `0` represents the foreground/human class and non-zero (`255`) represents background, causing **direct foreground/background inversion**.
   - Even worse, `selfie_segmenter.tflite` only recognizes human selfies. Reproducing `apple-green.webm` (`256×192`, red apple `#dc2626` + green leaf `#159a28` centered on `#18b832` green screen) in live Chromium verified that existing `/video-tools` output preserved the green background (`topLeftBg=[18,183,49,255]`, `bottomRightBg=[25,183,51,255]`) while erasing the apple (`appleCenter=[12,25,40,255]`, `#0f172a` solid backdrop).
2. **Absence of Foreground Ownership Protection Before Color Removal:**
   - There was no foreground detector, no chroma-key engine, and no protection mask preventing color-matched object parts (e.g., green leaves on a green screen) from being erased.
3. **Hard Binary Masking Without Edge Matting or Spill Correction:**
   - Every frame wrote binary `255`/`0` alpha without trimap soft matting, edge-aware guided refinement, or green despill.
4. **No Temporal Object Tracking or Flicker Suppression:**
   - Frames were processed independently without motion tracking, bounding-box/component correspondence, or temporal alpha stabilization.
5. **Main-Thread Execution & Missing Mask/Object UX:**
   - `ImageSegmenter.segmentForVideo` and pixel loops ran on the UI main thread inside `videoEngine.ts`, with no video analysis step, no multi-object selection, no manual keep/remove mask correction, and no Original / Processed / Mask inspection switcher.

### Libraries Audited: Retain vs. Replace
- **Retain:**
  - `mediabunny` (`MPL-2.0`) + **WebCodecs** for zero-dependency demuxing, async `process(sample)` transform pipeline, VP9 dual-plane alpha (`alpha: "keep"`) WebM/MKV muxing, and audio track preservation.
  - `@ffmpeg/ffmpeg` (`MIT` wrapper; `public/ffmpeg/` cores) strictly for non-alpha fallback encoding where WebCodecs lacks a container/codec.
  - `@huggingface/transformers` (`Apache-2.0`) + shared **ONNX inference utilities** (`onnx-community/ormbg-ONNX` general object segmentation, `Xenova/modnet` WASM portrait fallback).
- **Replace:**
  - Replace hardcoded `selfie_segmenter.tflite` single-model `categoryMask !== 0` video removal in `videoEngine.ts` with the modular multi-engine pipeline under `src/features/videos/background-removal/` + `src/lib/background-removal/`.

---

## 2. Phase 3 Model & Strategy Evaluation (Client-Side Browser)

| Candidate | Scope | Browser Support | Observed Performance | License | Decision |
|---|---|---|---|---|---|
| **`onnx-community/ormbg-ONNX`** | General objects, products, apples, leaves, portraits, complex scenes (`1024×1024`) | WebGPU (`fp16` `84 MB`) + WASM (`fp32`) | Verified `3.7–5.2s` WebGPU keyframe inference on Intel Gen-9 GPU; accurate across non-human objects & portraits | **Apache-2.0** | **Adopt as Primary Keyframe General Segmenter** |
| **`Xenova/modnet`** | Portraits & hair matting (`512px`) | **WASM-only** (`fp32` `24.7 MB`); blocked on WebGPU due to shader halo corruption | Verified `~2.4s` WASM inference | **Apache-2.0** | **Adopt as Fast Portrait WASM Option** |
| **Keyframe AI + Fast Motion Optical Tracker (`ObjectTracker`) + Guided Filter** | Temporal video tracking & per-frame contour snapping | Pure JS/Canvas/OffscreenCanvas in Web Worker (`100%` browsers) | `<8 ms/frame` intermediate tracking + guided filter edge locking; scene-cut auto keyframe trigger | **Built-in (MIT)** | **Adopt for Video Temporal Consistency & Interactive Speed** |
| **SAM 2 ONNX (Tiny/Small)** | Promptable video memory-bank tracking | Requires multi-hundred MB weights (`>150–350 MB`) + complex WebGPU memory-bank encoders; exceeds mobile/cache budgets | Slow cold load & high VRAM OOM risk alongside video encoders | Apache-2.0 | **Deferred** (rely on ORMBG keyframes + multi-object click tracker + fast patch optical flow) |
| **MediaPipe `selfie_segmenter.tflite`** | Human selfies only | WebGL2/CPU WASM | `categoryMask` inverted in prior code; fails completely on apples/objects | Apache-2.0 | **Retire from general/auto video removal** |

---

## 3. Target Modular Architecture

Pure shared math (`src/lib/background-removal/`) powers both Image Tools and Video Tools with zero cross-feature boundary violations (`features -> lib -> types/config`):

```text
src/lib/background-removal/
├── maskMath.ts             # O(N) sliding box blur, Fast Guided Filter, BFS islands & pinhole fill
├── tensorPreprocess.ts     # Aspect-preserving letterbox tensor builder & sub-pixel unpad
└── onnxModelLoader.ts      # Lazy WebGPU/WASM session cache with blocked-provider & quota guards

src/features/videos/background-removal/
├── types/videoBg.ts               # Analysis report, modes, multi-object metadata, tracker state
├── engine/videoAnalyzer.ts        # Multi-keyframe VideoSampleSink inspection & temporal stats
├── engine/backgroundDetector.ts   # Corner/border temporal median, green/blue/uniform/complex detect
├── engine/foregroundDetector.ts   # Primary ownership detection, multi-object discovery, brush merge
├── engine/segmentationEngine.ts   # ORMBG/MODNet keyframe segmentation + quality validation
├── engine/objectTracker.ts        # Coarse-to-fine block motion tracking + scene-change trigger
├── engine/chromaKeyEngine.ts      # Chromaticity Lab/YCbCr chroma key gated by foreground ownership
├── engine/alphaMattingEngine.ts   # 3-zone trimap + closed-form color boundary soft alpha estimation
├── engine/edgeRefinementEngine.ts # Speckle/hole cleanup, Guided Filter edge snap, temporal EMA
├── engine/colorDespillEngine.ts   # Boundary-only green/blue reflection despill (core intact)
├── engine/videoFrameProcessor.ts  # Per-frame pipeline orchestration & preview buffer rendering
├── engine/videoReconstructionEngine.ts # Mediabunny WebCodecs Conversion + VP9 alpha muxing
├── engine/videoExportEngine.ts    # Format capability guard (true VP9 alpha WebM/MKV vs solid MP4)
└── workers/videoBg.worker.ts      # Off-main-thread execution worker with hard cancel support
```

---

**Related:** [Architectural Decisions](../decisions/ARCHITECTURAL_DECISIONS.md) | [Worker Architecture](../architecture/WORKER_ARCHITECTURE.md)
