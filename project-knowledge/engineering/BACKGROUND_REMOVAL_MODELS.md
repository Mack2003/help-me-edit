# Client-Side AI Background Removal Models & Root-Cause Research

> **Status:** Active Reference (Phase 2 Verified Benchmarks & Phase 1 Root-Cause Audit)
> **Scope:** Strictly client-side, on-device ONNX inference models evaluated for privacy, permissive commercial licensing, browser WebGPU/WASM compatibility, accuracy, download footprint, and memory behavior.

---

## 1. Phase 1 Root-Cause Audit of Prior Implementation

Inspecting `src/features/images/workers/image.worker.ts` (pre-upgrade) and reproducing the failure inside live Edge/Chromium (`Intel Gen-9 WebGPU` vs. `WASM`) on `public/images/sample-portrait.webp` (`1024x1024`) and `public/images/sample-camera.webp` (`1200x896`) identified four distinct causes of broken cutouts:

1. **WebGPU Execution Corruption on `Xenova/modnet` (`onnxruntime-web@1.31.0-dev`):**
   - Running `Xenova/modnet` (`dtype: "fp32"`) on `device: "webgpu"` with Intel Gen-9 GPU produced an inverted/corrupted foreground matte where the interior of the face, dark hair, and jacket became transparent while a bright background-colored halo ring remained opaque around the outer silhouette (`sample-portrait-cutout.webp` bloated to `200 KB` vs. `131 KB` under WASM).
   - Forcing the exact same model to `device: "wasm"` in the same browser immediately eliminated the hollow interior corruption, confirming a WebGPU execution mismatch in ORT-Web for MODNet's graph on that GPU backend.
2. **Domain Mismatch (Portrait Model Applied to All Images):**
   - `Xenova/modnet` is trained specifically on human portraits (`512px` shortest edge). When applied to non-human objects such as `sample-camera.webp`, MODNet eroded metallic highlights and camera body regions (`fgRatio: 0.226`).
3. **Lack of Edge Refinement & Color Decontamination:**
   - The previous pipeline copied `BackgroundRemovalPipeline`'s `512px` upscaled `uint8` alpha directly into `ImageData` without image-guided upsampling, connected-component cleanup, continuous alpha edge matting, or edge color decontamination — leaving background color halos on fine hair and soft boundaries.
4. **No Post-Inference Quality Gate or Fallback:**
   - The worker blindly accepted every model output without checking for hollow interiors, halo rings, excessive fragmentation, or near-empty/near-full masks.

---

## 2. Model Evaluation & Observed Benchmarks

All candidate checks ran locally with zero remote user media uploads using `@huggingface/transformers@4.3.2` in both live headless Edge/Chromium (`Intel Gen-9 WebGPU` + `WASM`) and `onnxruntime-node` (CPU reference).

| Candidate Model | Upstream Repo / HF ID | Weight & Code License | File Sizes (ONNX) | Input / Normalization Spec | Observed Accuracy & Latency | Verdict |
|---|---|---|---|---|---|---|
| **ORMBG** | `schirrmacher/ormbg`<br>`onnx-community/ormbg-ONNX` | **Apache-2.0** (code & weights, commercial OK) | `fp32`: `168.0 MB`<br>`fp16`: `84.0 MB`<br>`int8`/`quantized`: `42.3 MB` | `[1, 3, 1024, 1024]` RGB, rescale `1/255` (`[0, 1]`), no ImageNet mean/std | **WebGPU (`fp16`):** Load `20.4s` cold, portrait `5.18s`, camera `3.69s`; `1024x1024` matte in `[0,1]`; accurate on BOTH portrait (`fgRatio 0.507`) & camera (`0.234`).<br>**CPU (`fp32`):** `4.2s` portrait, `2.76s` camera.<br>**CPU (`int8`):** `35.17s` portrait (too slow on WASM/CPU). | **ADOPT (Primary General / Object / WebGPU Model)** |
| **MODNet** | `ZHKKKe/MODNet`<br>`Xenova/modnet` | **Apache-2.0** (code & weights, commercial OK) | `fp32`: `24.7 MB`<br>`fp16`: `12.4 MB`<br>`uint8`: `6.3 MB` | `[1, 3, H, W]` shortest edge `512`, `divisible by 32`, mean/std `[0.5, 0.5, 0.5]` (`[-1, 1]`) | **Browser WASM (`fp32`):** Load `8.69s` cold, portrait `2.38s`, camera `2.61s`; strong continuous `0..1` hair alpha for portraits.<br>**Browser WebGPU (`fp32`):** **Produces severe hollow-subject + white-halo corruption on Intel Gen-9.**<br>Non-portrait camera misses body parts. | **ADOPT (WASM-Only Portrait / Lightweight Fallback)** |
| **BiRefNet Lite** | `ZhengPeng7/BiRefNet`<br>`onnx-community/BiRefNet_lite-ONNX` | **MIT** (code & weights, commercial OK) | `fp32`: `213.6 MB`<br>`fp16`: `109.2 MB` | `[1, 3, 1024, 1024]` (`input_image`), ImageNet mean/std `[0.485, 0.456, 0.406] / [0.229, 0.224, 0.225]`, logits requiring `sigmoid` | **Browser WebGPU (`fp16`):** **Timed out (>45s)** on Intel Gen-9 WebGPU.<br>**CPU (`fp32`):** `55.5s` portrait, `130.9s` camera (`fgRatio 0.246`, sharp dial detail). Too heavy (>109 MB) & slow (~1–2 min/image) for interactive default browser tab UX. | **REJECT as Default** (Keep optional high-end spec metadata only) |
| **BEN2** | `PramaLLC/BEN2`<br>`onnx-community/BEN2-ONNX` | **MIT** (Base HF weights; commercial API separate) | `BEN2_Base.onnx`: `212.6 MB`<br>`fp16`: `209.0 MB` | `[1, 3, 1024, 1024]`, ImageNet mean/std | **Browser Cache & WebGPU:** Triggered browser `CacheStorage` **`QuotaExceededError`** on ephemeral storage alongside other weights and **timed out (>45s)** on Intel Gen-9 WebGPU. | **REJECT** (Too large for browser cache & client RAM ceilings) |
| **BRIA RMBG-1.4 / 2.0** | `briaai/RMBG-2.0` | **Non-Commercial / Source-Available** | ~176–900 MB | `1024x1024` | Clean segmentation quality, but **prohibits commercial distribution** without enterprise license. | **REJECT (License)** |
| **IMG.LY Background Removal** | `@imgly/background-removal` | **AGPL-3.0** | ~40–80 MB | IS-Net/U2-Net | Good quality, but AGPL-3.0 copyleft incompatible with permissive MIT/Apache-2.0 distribution without paid license. | **REJECT (License)** |
| **DIS / IS-Net (`isnet-general-use`, `isnet-anime`)** | `xuebinqin/DIS` | Apache-2.0 code, **restricted/research dataset provenance** (DIS5K / Anime) | ~176 MB (`fp32`) | `1024x1024` | `ormbg` provides a verified clean-room Apache-2.0 alternative without ambiguous dataset weight provenance. | **REJECT (Prefer verified `ormbg`)** |

---

## 3. Selected Multi-Strategy Architecture

To achieve fast execution across low-end WASM laptops and WebGPU desktops without exposing model selection to users:

1. **Primary General & Object Engine (`ormbg-ONNX`):**
   - Used on **WebGPU (`fp16`, `84 MB`)** for products, objects, multi-subject scenes, animals, cartoons/3D characters, illustrations, and high-res portraits when WebGPU is active and device memory is sufficient (`>= 4 GB`).
2. **Fast Portrait & Low-Memory / WASM Engine (`Xenova/modnet`):**
   - Strictly restricted to **`wasm` (`fp32`, `24.7 MB`)** (WebGPU explicitly disabled for MODNet due to Phase 1 shader corruption).
   - Used automatically for portraits on WASM-only / constrained devices (`< 4 GB` RAM) and as fast portrait fallback when WebGPU `ormbg` is unavailable or fails quality validation.
3. **Zero-Model Chroma-Key & Hybrid Solid-Backdrop Engine (`chroma-key-engine.ts`):**
   - Instant `<50 ms` perceptual Lab + Euclidean border estimator with spatial center foreground protection, edge-barrier flood fill, and alpha fusion alongside neural segmentation when images sit on uniform white, black, green, blue, or flat illustration backdrops.
4. **Matte Refinement + Original RGB Compositor (`matte-refinement.ts`, `compositor.ts`):**
   - Guides the neural probability mask onto full-resolution original image luminance/chrominance edges (Fast Guided Filter), cleans isolated noise speckles, preserves thin foreground details, applies edge-only foreground color decontamination, and composites **`Final RGBA = Original RGB + Refined Alpha`**.

---

**Related:** [Architectural Decisions](../decisions/ARCHITECTURAL_DECISIONS.md) | [Tech Stack](../architecture/TECH_STACK.md) | [Media Processing Standards](MEDIA_PROCESSING_STANDARDS.md)
