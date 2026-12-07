# Next Tasks

> **Status:** Phases 01–06 are complete and verified on Chromium + Vitest.

---

## Optional Post-Phase-06 Enhancements

1. **Cross-Browser Playwright Matrix (`KI-10`):**
   - Run `tests/e2e/platform.spec.ts` against Firefox and WebKit (Safari) to certify FFmpeg fallback and WebCodecs behavior across non-Chromium engines.
2. **Self-Host AI Model Weights (Optional Offline Hardening):**
   - Optionally mirror `onnx-community/ormbg-ONNX`, `Xenova/modnet`, and `selfie_segmenter.tflite` into `/public/models/` if strict air-gapped offline execution without first-run Hugging Face / GCS fetches is desired.
3. **LGPL FFmpeg Core Swap (`KI-04`):**
   - If releasing commercially under a proprietary license, compile and drop an LGPL-only WASM core into `public/ffmpeg/{st,mt}/`.

---

**Related:** [Implementation Plan](IMPLEMENTATION_PLAN.md) | [Development Status](DEVELOPMENT_STATUS.md) | [Known Issues](KNOWN_ISSUES.md)
