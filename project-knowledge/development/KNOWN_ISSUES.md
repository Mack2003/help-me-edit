# Known Issues, Gaps & Unresolved Questions

---

## 1. Open Research & Browser Matrix Caveats

| ID | Area | Description | Resolution Path |
|---|---|---|---|
| **KI-01** | **Design Reference Live Inspection** | Live Chrome DevTools inspection of `https://bgeraser.com/` and `https://findutils.com/media/video-format-converter/` failed in Phase 01 because Chrome remote debugging was not active. | Optional manual UX review later; own UI is verified end-to-end. |
| **KI-02** | **Unverified Verbal Reference** | `"video formats dot com"` exact domain URL remains unconfirmed by user. | Confirm URL with user if future design benchmark is desired. |
| **KI-09** | **Webpack Worker & MediaPipe Build Warnings** | `next build --webpack` emits non-fatal dynamic-expression/circular-chunk warnings inside `@jsquash/avif/codec/enc/avif_enc_mt.worker.mjs` and `@mediapipe/tasks-vision/vision_bundle.mjs`. Runtime execution in Chromium verified clean (`0` page/console errors). | Monitor on future Next.js / `@jsquash` upgrades. |
| **KI-10** | **Cross-Browser Matrix Scope (Firefox / WebKit)** | Full Playwright E2E suite verified on **Chromium**. Firefox and WebKit (Safari) engines were not locally executed in Playwright; WebCodecs AAC/mobile gaps are handled via capability probing and FFmpeg fallback in code. | Run Playwright `--project=firefox` / `--project=webkit` in CI/macOS for cross-browser certification. |
| **KI-11** | **Wide Translucent Edge Gradients & WebGPU `MODNet` Block** | Wide soft radial translucent gradients scored lower (`IoU 0.7986`) than solid-core subjects (`0.9748–1.0000`) under conservative chroma/guided perimeter tightening. Additionally, `Xenova/modnet` is explicitly blocked from `webgpu` EP in `model-metadata.ts` due to Intel Gen-9 ORT-Web shader halo corruption (`BACKGROUND_REMOVAL_MODELS.md`), routing WebGPU workloads cleanly to `onnx-community/ormbg-ONNX` (`fp16`) instead. | Keep `modnet` WASM-only until upstream ONNX Runtime WebGPU shader fixes are certified across GPUs. |
| **KI-12** | **`@ffmpeg/core-mt@0.12.10` `libopus` 48 kHz / `-filter_complex` OOB Trap** | Direct encoding to `libopus` at `48000 Hz` or straight out of multi-input `-filter_complex` (`concat`/`amix`) throws `RuntimeError: memory access out of bounds` inside `@ffmpeg/core-mt` WASM. Handled transparently in `audioEngine.ts` via lossless intermediate `pcm_s16le` WAV staging and a `24000 Hz` Opus encoding guard (`ffmpegArgs.ts` remains explicit). | Monitor upstream `@ffmpeg/core-mt` WASM updates; remove staging guard once `48 kHz libopus` OOB is fixed upstream. |

---

## 2. Licensing & Release Notes

| ID | Area | Description | Blocking Phase |
|---|---|---|---|
| **KI-04** | **FFmpeg.wasm Core License (`GPL` vs `LGPL`)** | Self-hosted `@ffmpeg/core` and `@ffmpeg/core-mt` binaries in `public/ffmpeg/` carry **GPL-2.0-or-later** per ADR-011. If proprietary distribution is desired, replace `public/ffmpeg/` binaries with a custom LGPL-only WASM build. | Distribution / Release Gate |

*(Resolved: `KI-03` via ADR-009, `KI-05` via ADR-007, `KI-06` via ADR-012, `KI-07` & `KI-08` resolved via Playwright Chromium + Vitest verification.)*

---

**Related:** [Architectural Decisions](../decisions/ARCHITECTURAL_DECISIONS.md) | [Reference Analysis](../design/REFERENCE_ANALYSIS.md) | [Next Tasks](NEXT_TASKS.md)
