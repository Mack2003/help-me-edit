# SKILL 03 â€” Premium UI/UX Engineering

## 1. Purpose

Ensure every screen, workspace, upload flow, settings panel, queue item, and download action feels like a crafted, authoritative desktop-caliber creative utility â€” rejecting generic AI-generated templates, cluttered dashboards, and decorative card bloat.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Designing or implementing pages, tool workspaces, navigation, or landing screens.
- Building upload dropzones, file cards, batch queues, conversion settings controls, progress feedback, before/after previews, error states, or download flows.
- Defining or updating design tokens, typography, color systems, spacing, or micro-interactions.

## 3. Responsibilities

- Translate product workflows into clear, calm, high-trust interfaces that foreground the user's media and conversion controls.
- Maintain visual hierarchy, typographic precision, consistent spacing rhythm, and disciplined color usage across light and dark modes.
- Design friction-free upload, clear per-file vs. batch-global controls, honest progress/stage feedback, and unmistakable privacy cues ("Processed locally on your device").
- Ensure responsive usability across desktop, tablet, and mobile viewports.

## 4. Engineering Principles

- **Utility First, Zero Visual Noise:** Media tools should feel focused and tactile (like a modern studio utility), not a SaaS marketing funnel full of generic gradient cards and filler icons.
- **Clarity Over Density:** Expose essential controls immediately (target format, quality/preset, primary action); place expert controls (chroma subsampling, sample rate, custom dimensions, codec selection) in clean collapsible/secondary groups.
- **Honest System Feedback:** Communicate exact processing stages (`Validating` -> `Loading engine` -> `Processing 42%` -> `Ready` / `Failed`), estimated/actual size savings (e.g., `4.2 MB -> 680 KB (-84%)`), and clear recovery actions on failure.
- **Single-File Elegance + Batch Scalability:** The workspace must feel effortless for 1 file (preview + comparison + instant download) and structured for 20+ files (compact queue rows/cards, bulk actions, individual & ZIP download).

## 5. Implementation Standards

- **Typography & Numbers:** Use clean geometric/grotesque sans-serif for UI, monospace with `tabular-nums` for file sizes, bitrates, dimensions, durations, and percentages so numbers never jitter during updates.
- **Purposeful Visual Media, Sizing, Placement & Geometry:**
  - Every image must earn its space (hero focal anchor, domain studio visual cue, sample media for instant trial, or before/after comparison) — never scatter decorative stock graphics arbitrarily.
  - **Shape-to-Context Mapping:**
    - *Hero Focal Frame:* Soft editorial squircle (`rounded-[28px]`) or pill-arch silhouette paired cleanly beside hero copy (`lg:grid-cols-[1.15fr_0.85fr]`) with `1px` border and subtle depth; collapse or keep compact on mobile so the primary CTA/dropzone stays visible.
    - *Domain Studio Cards:* Bounded `aspect-[16/9]` or `aspect-[4/3]` (`rounded-xl`) header visuals using `object-cover` so all sibling cards align horizontally with zero height jitter.
    - *Portraits / Subjects vs. Hardware / Objects:* Use circular (`rounded-full`) or top-arch (`rounded-t-full rounded-b-2xl`) masks for human/portrait cutouts and `rounded-2xl` squircles for product/object samples.
    - *Alpha Cutout Previews:* Always render transparent PNG/WebP background-removal results over a subtle neutral CSS checkerboard so edge quality is immediately verifiable.
  - **Strict Layout & Asset Integrity:** Always enforce explicit `aspect-*` containers and `width`/`height` + `sizes` (zero layout shift, zero stretching), use `object-cover` or `object-contain` intentionally, protect overlaid badges with solid/frosted surface pills, and self-host all static imagery as **optimized WebP (`public/images/*.webp`)** with `priority` on the above-the-fold hero image and lazy decoding elsewhere so `COEP: require-corp` never blocks assets and LCP stays instant.
- **Upload Experience:** Support drag-and-drop (with full-zone active state), file picker button, paste from clipboard (where applicable for images), clear accepted-format hints, and immediate client-side validation feedback.
- **Settings Ergonomics:** Provide sensible presets ("Balanced", "Smallest Size", "Lossless / Max Quality") alongside manual overrides; clearly show whether a setting applies to the selected file or all queued items.
- **Error & Empty States:** Every error must explain *why* it happened in plain language and *what to do next* (e.g., "Retry", "Switch to compatible format", "Remove file"). Never show raw stack traces.
- **Micro-Interactions & Motion:** Subtle, fast state transitions (`150-200ms`); respect `prefers-reduced-motion`; never block interaction with slow decorative animations.
- **Accessibility:** Minimum 4.5:1 text contrast (3:1 for large text/UI controls), full keyboard focus management (including file removal, retry, cancel, and modal/drawer traps), and `aria-live` status announcements.

## 6. Architecture Requirements

- Design tokens (colors, spacing, radii, typography, z-index, elevation) live centrally in `globals.css` (`@theme inline`) and design documentation, never as ad-hoc magic hex values inside components.
- Shared UI primitives (`Button`, `Slider`, `Select`, `Progress`, `Badge`, `Dialog`, `Tabs`) follow `shadcn/ui` patterns in `src/components/ui/` and are composed into domain components (`Dropzone`, `QueueItem`, `ComparisonSlider`, `DownloadBar`).

## 7. Things to Avoid

- Generic AI-generated "bento grid" marketing clutter, neon glow borders, or repetitive 3-column feature cards with meaningless icons.
- Hiding core actions (Upload, Convert, Download) below the fold on desktop viewports.
- Making users hunt through nested tabs just to change output format or download a processed file.
- Using color alone to convey status (always pair status color with an icon and text label).
- Rendering unformatted bytes (`4194304 bytes` instead of `4.0 MB`) or jittering progress counters.

## 8. Required References

- [project-knowledge/design/DESIGN_SYSTEM.md](../../../project-knowledge/design/DESIGN_SYSTEM.md)
- [project-knowledge/design/UI_UX_GUIDELINES.md](../../../project-knowledge/design/UI_UX_GUIDELINES.md)
- [project-knowledge/design/REFERENCE_ANALYSIS.md](../../../project-knowledge/design/REFERENCE_ANALYSIS.md)
- [project-knowledge/product/USER_FLOWS.md](../../../project-knowledge/product/USER_FLOWS.md)

## 9. Expected Deliverables

- Cohesive, responsive, accessible UI implementations matching the Design System.
- Updated `COMPONENT_INVENTORY.md` when new shared UI components are introduced.

## 10. Validation Checklist

- [ ] Primary upload/tool workflow is immediately usable above the fold on desktop and mobile.
- [ ] `tabular-nums` applied to all live counters, file sizes, durations, and percentages.
- [ ] Empty, loading/model-download, processing, cancelled, partial-failure, and completed states all designed and verified.
- [ ] Keyboard-only navigation and contrast ratios checked.
- [ ] `prefers-reduced-motion` respected.

## 11. Related Project Memories

- [project-knowledge/design/COMPONENT_INVENTORY.md](../../../project-knowledge/design/COMPONENT_INVENTORY.md)
- [project-knowledge/product/FEATURES.md](../../../project-knowledge/product/FEATURES.md)
