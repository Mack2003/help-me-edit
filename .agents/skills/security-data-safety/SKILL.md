# SKILL 05 â€” Security and Data Safety

## 1. Purpose

Enforce strict client-side data safety, input validation, resource/memory protection, ZIP hygiene, supply-chain discipline, and verifiable zero-upload privacy guarantees across the entire platform.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Accepting, inspecting, decoding, or storing user-uploaded `File` / `Blob` / `ArrayBuffer` inputs.
- Implementing file validation, MIME/magic-byte inspection, dimension/size limits, or ZIP creation.
- Managing `URL.createObjectURL`, `ImageBitmap`, `VideoFrame`, `AudioData`, or WebGPU/WASM heap allocations.
- Adding third-party npm packages, WASM binaries, AI model weights, or HTTP headers (CSP, COOP/COEP).

## 3. Responsibilities

- Validate every uploaded file by **magic-byte signature** (file header inspection) in addition to MIME type and extension â€” never trust filenames or `file.type` alone.
- Guard against decompression bombs, malformed headers, and excessive dimensions (e.g., `100000x100000` pixel images or multi-gigabyte uncompressed buffers) that crash tabs or exhaust RAM.
- Enforce zero-leak lifecycle cleanup for `blob:` URLs, `ImageBitmap`, `VideoFrame`, `OffscreenCanvas`, WebGL/WebGPU textures, and terminated Web Workers.
- Ensure ZIP archives neutralize path traversal (`../`, leading `/`, Windows drive letters, null bytes) and filename collisions.
- Maintain truthful privacy behavior: zero outbound media uploads, zero telemetry containing filenames/metadata, and explicit documentation of any static asset/model CDN fetches (or self-hosting).

## 4. Engineering Principles

- **Zero-Trust Input Handling:** Treat every user file as potentially corrupted, mislabeled, or resource-abusive.
- **Fail Closed on Ambiguity:** Reject unrecognized magic bytes or corrupted headers early with a clear message before passing buffers into WASM or WebCodecs decoders.
- **Privacy by Architecture:** Media bytes never leave `window` / `Worker` memory. External network requests must be strictly limited to static app/WASM/model assets (ideally self-hosted under `/public` or documented CDN origins with SRI/pinned versions).
- **Minimal Dependency Surface:** Every dependency adds supply-chain and license risk; prefer platform APIs or vetted single-purpose libraries.

## 5. Implementation Standards

- **File Signature Validation (`src/lib/file-validation/`):**
  - Read only the first header slice (`file.slice(0, 64)` or `4100` bytes for container boxes like `ftyp`, `EBML`, `RIFF`, `ID3`, `OggS`, `fLaC`, `PNG`, `JPEG`, `WEBP`, `AVIF` ISOBMFF brand).
  - Verify header magic bytes match an allowed format before enqueueing.
- **Resource & Dimension Ceilings:**
  - Enforce configurable limits in `src/config/` (max image megapixels / max width & height before decode or via header parsing, max concurrent jobs, max file size warnings/caps per device tier).
  - Always `close()` WebCodecs `VideoFrame` and `AudioData` objects in `try/finally` blocks; `close()` `ImageBitmap` after canvas upload.
  - Always call `URL.revokeObjectURL(url)` when previews/downloads are replaced, removed, or unmounted.
- **ZIP Safety:**
  - Sanitize every filename entering `fflate` (strip directory prefixes, `..`, control chars, reserved OS names, and deduplicate names safely).
- **CSP & Headers:**
  - If `COOP: same-origin` and `COEP: require-corp` are enabled for `SharedArrayBuffer`, verify third-party requests are blocked or explicitly scoped; avoid `unsafe-eval` unless strictly required by a verified WASM runtime (prefer `'wasm-unsafe-eval'` over `'unsafe-eval'`).

## 6. Architecture Requirements

- Centralized validation gate in `src/lib/file-validation/` runs synchronously/asynchronously on small header slices *before* a job enters the processing queue.
- Resource registry or cleanup hooks track active object URLs and worker handles per job so cancellation or unmount releases 100% of references.
- Any external fetch (e.g., model weights or WASM core) is declared in [project-knowledge/engineering/SECURITY_STANDARDS.md](../../../project-knowledge/engineering/SECURITY_STANDARDS.md).

## 7. Things to Avoid

- Checking only `file.name.endsWith('.png')` or `file.type === 'image/png'`.
- Reading an entire 2 GB video file into `file.arrayBuffer()` upfront when streaming or `File.slice()` works.
- Leaving `URL.createObjectURL` calls without corresponding `revokeObjectURL` cleanup.
- Using `dangerouslySetInnerHTML` with user-supplied filenames or media metadata (EXIF/ID3 tags can contain XSS payloads!).
- Sending filenames, file sizes, or media thumbnails to analytics or external endpoints while claiming "100% private / nothing leaves your device."

## 8. Required References

- [project-knowledge/engineering/SECURITY_STANDARDS.md](../../../project-knowledge/engineering/SECURITY_STANDARDS.md)
- [project-knowledge/engineering/MEDIA_PROCESSING_STANDARDS.md](../../../project-knowledge/engineering/MEDIA_PROCESSING_STANDARDS.md)
- [project-knowledge/architecture/TECH_STACK.md](../../../project-knowledge/architecture/TECH_STACK.md)

## 9. Expected Deliverables

- Magic-byte file validator with unit tests for spoofed extensions and corrupted headers.
- Deterministic resource cleanup (`finally` blocks, URL revocation, frame `.close()`).
- Sanitized ZIP filenames and documented network/CSP/license posture.

## 10. Validation Checklist

- [ ] Spoofed extension test (e.g., `.txt` or `.exe` renamed to `.png` / `.mp4`) rejected before processing.
- [ ] Corrupted/truncated file fails cleanly without crashing the UI or hanging the worker.
- [ ] Zero `blob:` URL leaks across batch add -> process -> cancel -> clear cycles.
- [ ] All `VideoFrame`, `AudioData`, and `ImageBitmap` instances closed in `finally` blocks.
- [ ] Filename metadata rendered safely as text (no HTML injection via EXIF/ID3/filenames).
- [ ] Network tab shows zero user-media uploads during processing.

## 11. Related Project Memories

- [project-knowledge/architecture/DATA_FLOW.md](../../../project-knowledge/architecture/DATA_FLOW.md)
- [project-knowledge/engineering/TESTING_STANDARDS.md](../../../project-knowledge/engineering/TESTING_STANDARDS.md)
