# Design Reference Analysis

> **Research Integrity Notice:**
> Live interactive browser inspection (Chrome DevTools at desktop `1440px` and mobile `390px`) was **unavailable** during Phase 01 because Chrome remote debugging was not active on the host (`DevToolsActivePort` ENOENT).
> Consequently, this document strictly separates:
> 1. **Verified Web-Search Observations** (publicly indexed capabilities and UI descriptions).
> 2. **Unverified Visual/Interactive Items** (explicitly marked for live verification before Phase 02/03 UI implementation rather than fabricated).

---

## 1. Reference 1: `https://bgeraser.com/`

### Observed via Web Search
- **Core Purpose:** AI background eraser / cutout tool supporting drag-and-drop or browse uploads for JPEG, PNG, and WebP images.
- **Batch Workflow:** Supports multi-image batch processing (reported up to 20 images per batch) so users don't have to upload one by one.
- **Download Workflow:** Offers both **individual transparent PNG / solid-color downloads** and a **bulk ZIP download** of all processed results.

### Could NOT Be Verified (Browser Unavailable)
- Exact homepage hero-to-tool above-the-fold ratio, header navigation items, and upsell/pricing placement.
- Exact file card layout, before/after comparison slider implementation, loading/progress animation, error alerts, and mobile (`390px`) responsive stacking.
- Screenshots were not captured.

### Design Lessons for Our Platform
- **Adopt:** Combine drag-and-drop batch ingestion with **both** individual item downloads and a 1-click **ZIP bundle** once results finish.
- **Improve / Differentiate:** Unlike SaaS sites that gate batch counts or upload files to cloud servers, emphasize immediate **local-first processing transparency** and unbounded queue usability (subject only to device RAM via bounded queues).

---

## 2. Reference 2: `https://findutils.com/media/video-format-converter/`

### Observed via Web Search
- **Core Purpose:** Privacy-focused, client-side browser **Video Format Converter** converting locally without server uploads, sign-up walls, or software installs.
- **Tool Navigation / Ecosystem:** Part of a broader "Media Tools" suite using a *"One job each"* philosophy (separate focused tools for Video Converter, Video Compressor, Video Trimmer, Video Resizer, Video Rotator, GIF to Video, Extract Audio).
- **Upload & Controls:** Prominent drag-and-drop / file-browse area, focused target format selector (**MP4, WebM, MKV**), single primary convert CTA, and inline browser progress feedback.

### Could NOT Be Verified (Browser Unavailable)
- Exact header/tool-switcher hierarchy, multi-file queue card appearance, advanced codec/bitrate toggles (if any), error message styling, and mobile (`390px`) layout behavior.
- Screenshots were not captured.

### Design Lessons for Our Platform
- **Adopt:** Clean, minimalist, single-purpose clarity ("one primary job per workspace") without overwhelming multi-track timeline clutter. Keep core controls (dropzone + target format + convert CTA) uncluttered and front-and-center.
- **Improve / Differentiate:** Unify related adjustments naturally within each domain workspace (e.g., Video Tools lets you convert format + resize + adjust FPS/compression in one cohesive inspector without forcing users to jump across 5 separate pages and re-upload the same large video). Also add **pre-flight eligibility analysis** and **retry/cancel** controls for multi-file batches.

---

## 3. Unverified Reference: `"video formats dot com"`

- **Status:** **UNVERIFIED — Exact URL unknown.**
- The user verbally referenced a site described as `"video formats dot com"`. Per strict verification rules, no URL was guessed or fabricated.
- **Action Required:** Ask the user to confirm the exact domain URL before performing research or adding observations here.

---

## 4. Distinct Product Design Direction (Summary)

Our platform will NOT copy external branding, layouts, or assets. Instead, it synthesizes the strongest UX patterns:
1. **Immediate Utility Entry:** Dropzone and core controls visible immediately above the fold, paired with a calm local-privacy badge.
2. **Cohesive Domain Studios:** Group closely related tasks per media type (`/image-tools`, `/video-tools`, `/audio-tools`, `/batch-converter`) so users never have to re-upload a 500 MB file just to both resize and convert it.
3. **Scalable Queue Cards:** Seamless transition from 1-file rich preview/comparison to N-file batch queue with per-item progress, cancel, retry, individual download, and streaming ZIP export.

---

**Related:** [Design System](DESIGN_SYSTEM.md) | [UI/UX Guidelines](UI_UX_GUIDELINES.md) | [Known Issues](../development/KNOWN_ISSUES.md)
