# Design System Specification

> **Direction:** Clean, precision-crafted local studio utility — calm neutral surfaces, crisp typographic hierarchy, high-contrast status indicators, and zero decorative AI bloat.

---

## 1. Visual Identity & Tone

- **Aesthetic:** Precision desktop utility meets modern web studio (inspired by calm creator utilities rather than noisy ad-supported converter portals).
- **Theme Support:** Light and Dark mode via semantic CSS variables mapped through Tailwind CSS v4 `@theme inline`.
- **Distinct Branding:** Do not imitate `bgeraser.com`, `findutils.com`, or any external converter's brand colors, logos, or copy.

---

## 2. Color Token Architecture (Semantic)

Implement tokens in `src/app/globals.css` as CSS variables (`--background`, `--foreground`, etc.) so themes switch cleanly without component overrides:

| Token | Role | Intent |
|---|---|---|
| `--background` / `--foreground` | Canvas & primary ink | Neutral slate/zinc paper in light mode; deep charcoal (not pure `#000`) in dark mode |
| `--surface` / `--surface-elevated` | Workspace panels, file cards | Subtle 1-step contrast separation + 1px hairline `--border` instead of heavy drop shadows |
| `--muted` / `--muted-foreground` | Secondary metadata, hints | File metadata, codec notes, inactive labels (must retain >= 4.5:1 contrast) |
| `--primary` / `--primary-foreground` | Primary actions (`Convert`, `Download`) | Single focused accent color (e.g., crisp cobalt/indigo or emerald-teal — finalize in Phase 02) |
| `--success` / `--warning` / `--destructive` | Status & validation | Always paired with an explicit icon and text label (never color alone) |

---

## 3. Typography & Numeric Discipline

- **UI Sans:** Clean neo-grotesque or humanist sans (`Inter` or `Plus Jakarta Sans` via `next/font/google`).
- **Monospace / Technical Metrics:** `JetBrains Mono` or system mono with **`font-variant-numeric: tabular-nums`** applied to:
  - File sizes (`4.20 MB -> 612 KB`)
  - Percentage deltas (`-85%`)
  - Dimensions & FPS (`1920x1080 • 30 fps`)
  - Progress percentages (`42%`) and audio trim timestamps (`00:12.4 - 01:05.0`)
- **Scale:** Compact studio hierarchy (`12px` metadata, `14px` body/controls, `16px` card headers, `24–32px` tool headings — avoid oversized hero banners on tool pages that push the dropzone below the fold).

---

## 4. Spacing, Radii & Elevation

- **Spacing Grid:** `4px` base unit (`8px`, `12px`, `16px`, `24px`, `32px`).
- **Border Radius:** Consistent crisp radii (`8px` inputs/buttons, `12px` file cards, `16px` dropzone, `24px–28px` editorial hero visual frames).
- **Elevation:** Prefer `1px` crisp borders (`border-border`) and subtle surface shifts over heavy blur/shadow stacks.

---

## 5. Visual Imagery & Geometric Shape System

- **Self-Hosted WebP-First Assets:** All static imagery lives under `public/images/` as optimized **WebP** (`*.webp`) assets (`COEP: require-corp` safe, fast LCP, minimal transfer weight). Never serve unoptimized PNG/JPEG assets for UI showcase imagery.
- **Shape Language by Placement:**
  - **Editorial Hero Frame:** `rounded-[28px]` squircle or layered dual-frame composition (`aspect-[4/3]`) anchored beside hero copy.
  - **Studio Card Thumbnails:** Uniform `aspect-[16/9]` (`rounded-xl`) banners with `object-cover` so multi-column card grids stay aligned.
  - **Sample Subject / Cutout Demos:** `rounded-2xl` (`aspect-square` or `aspect-[4/3]`) for studio objects, `rounded-full` or top-arch (`rounded-t-full rounded-b-2xl`) for portrait subjects, and CSS checkerboard surfaces for alpha-transparent previews.
- **Anti-Clutter Guardrail:** Max 1 focal visual per section; zero random floating icons or unaligned aspect ratios.

---

**Related:** [UI/UX Guidelines](UI_UX_GUIDELINES.md) | [Component Inventory](COMPONENT_INVENTORY.md) | [Reference Analysis](REFERENCE_ANALYSIS.md)
