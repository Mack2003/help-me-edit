# UI/UX Guidelines

---

## 1. Workspace Layout Principles

1. **Tool First, Above the Fold:** Every tool route (`/image-tools`, `/video-tools`, `/audio-tools`, `/batch-converter`) must present its **title, privacy indicator, dropzone, and core settings** immediately above the fold on desktop (`1440px`) and cleanly reachable on mobile (`390px`).
2. **Two-Region Studio Pattern (Desktop):**
   - **Primary Canvas (Left / Center, ~65–70%):** Dropzone (collapsible/compact once files are added, with an explicit "+ Add more files" trigger) + File Queue / Interactive Preview & Before-After Comparison.
   - **Control Inspector (Right Sidebar or Sticky Panel, ~30–35%):** Output format, presets, quality/bitrate/dimensions, capability warnings, and primary **Process / Convert** CTA.
   - On mobile (`<768px`), stack cleanly: Dropzone -> Settings Summary / Drawer -> Queue -> Sticky Bottom Action/Download Bar.
3. **Zero Generic Dashboard Clutter:** No fake analytics charts, no decorative 3-column filler cards inside tool workspaces, no intrusive popups.

---

## 2. Upload & Ingestion UX

- **Multi-Modal Input:** Drag-and-drop onto the dropzone, click-to-browse file picker, and `Ctrl/Cmd+V` clipboard paste for image tools.
- **Explicit Accepted Formats & Limits:** Display supported input formats and local-processing assurance directly inside the dropzone.
- **Immediate Validation Feedback:** Invalid files (bad magic bytes, unsupported format, extreme dimensions) surface an inline, dismissible alert naming the exact file and reason — valid files in the same drop still enter the queue cleanly.

---

## 3. File Cards, Progress & Settings UX

- **Single-File vs. Batch Continuity:**
  - When 1 image/video/audio is loaded, prioritize rich preview (image comparison slider, audio waveform/player, video metadata + eligibility card).
  - When 2+ files are loaded, switch seamlessly to a structured queue list where each card shows: thumbnail/icon, sanitized filename, original metadata (`format • size • dimensions/duration`), stage badge, progress bar (`tabular-nums`), output size delta, and per-item actions (`Download`, `Retry`, `Cancel`, `Remove`).
- **Clear Scope for Settings:** Label clearly when settings apply to **All Files in Batch** vs. an individual file override.
- **Honest Stages:** Distinguish `"Loading engine (first run)..."` from `"Processing 45%"` so users never think a 40 MB WASM/model download is stuck at 0%.

---

## 4. Error Handling & Recovery UX

- Never fail silently or show raw JS stack traces.
- Every error card must offer a next step: **Retry**, **Adjust Settings** (e.g., lower resolution), or **Remove**.
- Partial batch failures must never block downloading successful files Individually or via **Download Successful as ZIP**.

---

## 5. Accessibility & Motion

- Keyboard-reachable dropzone (`<button>` / `<input type="file">` trigger), settings sliders/selects, cancel/retry/remove buttons, and download actions.
- `aria-live="polite"` status region summarizing queue completion/errors.
- Fast `150ms` transitions; honor `@media (prefers-reduced-motion: reduce)`.

---

## 6. Visual Imagery, Placement & Geometric Framing

- **Purposeful Visuals Only:** Use bespoke self-hosted **WebP** imagery (`public/images/*.webp`) to make the landing hub and studios lively and intuitive (hero visual anchor, uniform tool card banners, interactive sample images, and before/after comparisons) while keeping page weight ultra-low.
- **Shape-to-Position Rules:**
  - **Hero Anchor:** `rounded-[28px]` squircle container (`aspect-[4/3]`) balanced beside hero copy on desktop, compact on mobile so CTAs stay visible.
  - **Domain Cards:** Uniform `aspect-[16/9]` (`rounded-xl`) header visuals with `object-cover` and crisp `1px` inner border.
  - **Sample Cutout & Portrait Previews:** Circular (`rounded-full`) or arch (`rounded-t-full rounded-b-2xl`) frames for portrait cutouts; `rounded-2xl` (`aspect-[4/3]`) for studio objects; CSS checkerboard background behind transparent outputs.
- **Zero Layout Shift:** Every image sits inside an explicit aspect container with `sizes` and `object-cover` or `object-contain` — never raw unsized images.

---

**Related:** [Design System](DESIGN_SYSTEM.md) | [User Flows](../product/USER_FLOWS.md) | [Component Inventory](COMPONENT_INVENTORY.md)
