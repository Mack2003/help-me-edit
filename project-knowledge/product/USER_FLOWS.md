# Core User Flows

## 1. Landing & Tool Discovery Flow

1. User lands on `/` -> Immediately understands the core promise ("Process Images, Video & Audio Locally — Nothing Leaves Your Device") and sees clear entry points to **Image Tools**, **Video Tools**, **Audio Tools**, and **Batch Converter**.
2. User clicks a tool (e.g., `/image-tools` or `/audio-tools`) -> Navigates cleanly with top tool switcher always accessible.
3. Static shell loads instantaneously with zero heavy WASM/AI downloads until the tool workspace mounts or a job starts.

---

## 2. Single-File Processing Flow (Happy Path)

1. **Upload:** User drags & drops a file (or clicks to browse / pastes image) into the dropzone.
2. **Instant Client Validation:** Magic-byte header + size/dimension/eligibility check runs immediately. Metadata (filename, original size, format, dimensions/duration) renders in a focused preview/file card.
3. **Configure:** User selects target format/action (e.g., `WebP`, `Quality 80`, `Max width 1920px`) or chooses a preset.
4. **Process:** User clicks **Convert / Process**. First-time engine initialization shows `"Loading processing engine..."` (if WASM/AI model not yet cached), followed by live percentage progress and a **Cancel** button.
5. **Inspect & Download:** On completion, user sees output size + savings badge (e.g., `2.4 MB -> 410 KB (-83%)`), visual/audio preview (or before/after slider for image compression/BG removal), and a prominent **Download** button.

---

## 3. Batch Processing Flow

1. User drops multiple files (e.g., 15 PNG/JPG images or 6 MP3 files) at once or appends more files to an existing queue.
2. Invalid/unsupported files are flagged inline with clear reasons without blocking valid files from entering the queue.
3. User sets shared batch output settings (with optional per-item adjustments where supported) and clicks **Convert All**.
4. Bounded scheduler processes items according to device concurrency limits; completed items immediately expose individual **Download** buttons while remaining items run.
5. If 1 item fails (e.g., corrupted frame), it shows `Failed` + **Retry**; remaining items continue uninterrupted.
6. Once >= 1 item succeeds, **Download All (.zip)** bundles successful outputs via streaming ZIP generation.

---

## 4. Video Background Removal Pre-Flight Flow (Eligibility Analysis)

1. User uploads a video in the Video Background Removal workspace.
2. **Pre-Flight Eligibility Check** runs automatically before model load:
   - Probes codec decodability (`VideoDecoder.isConfigSupported`), resolution, FPS, duration, audio track, and GPU backend (WebGPU / WebGL2).
   - **Pass:** Shows green readiness summary + estimated processing note, enables **Remove Background**.
   - **Warn (Heavy):** e.g., 4K or >60s video -> recommends downscaling to 720p/1080p or trimming first, offers one-click preset adjustment.
   - **Block (Unsupported):** e.g., unsupported hardware decoder or malformed container -> explains why and suggests converting format/resolution first.

---

## 5. Error & Cancellation Recovery Flows

- **Cancellation:** Clicking **Cancel** on an active job aborts the worker task, revokes temporary allocations, marks item `Cancelled`, and offers **Retry** or **Remove**.
- **Engine / Memory Error:** Worker error surfaces a plain-English recovery card (`Retry`, `Lower resolution/quality`, or `Switch to compatible format`) rather than crashing the page.

---

**Related:** [Features](FEATURES.md) | [UI/UX Guidelines](../design/UI_UX_GUIDELINES.md) | [Data Flow](../architecture/DATA_FLOW.md)
