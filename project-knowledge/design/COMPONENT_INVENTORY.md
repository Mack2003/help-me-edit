# Component Inventory

> Updated after Phase 03 implementation. Keep statuses aligned with actual files in `src/components/` and `src/features/`.

---

## 1. Shared Primitives (`src/components/ui/`)

| Component | Path | Purpose | Status |
|---|---|---|---|
| `Button`, `Badge`, `Card`, `Progress`, `Alert` | `src/components/ui/*` | Core actions, status tags, containers, progress, alerts | **Implemented** |
| `Input`, `Label`, `Select`, `Slider`, `Switch` | `src/components/ui/*` | Settings inputs, quality/scale sliders, toggles | **Implemented** |
| `Tabs`, `Dialog`, `Accordion` | `src/components/ui/*` | Tabbed/modal controls | Planned (Phase 04–05) |

---

## 2. Shared Layout & Domain Components (`src/components/`)

| Category | Component | Path | Status |
|---|---|---|---|
| `layout/` | `AppHeader`, `BrandLogo`, `DesktopToolsNav` (hover Mega Menu) & `MobileToolsDrawer` (`ToolSwitcher.tsx`), `AppFooter`, `PrivacyBadge`, `ThemeToggle` | `src/components/layout/*` | **Implemented** |
| `upload/` | `MediaDropzone`, `ValidationErrorBanner` | `src/components/upload/*` | **Implemented** |
| `processing/` | `QueueList`, `QueueItemCard`, `BatchSummaryBar` | `src/components/processing/*` | **Implemented** |
| `media/` | `MediaMetadataPill`, `ImageComparisonSlider`, `AudioPreviewPlayer`, `VideoPreviewPlayer`, `VideoCropPreview` | `src/components/media/*` | **Implemented** |
| `shared/` | `ToolErrorBoundary`, `CapabilityNotice`, `FormatBadge`, `ToolRouteShell`, `ToolSeoContent` (`SeoStructuredData.tsx`), `Phase2WorkspaceShell` | `src/components/shared/*` | **Implemented** |

---

## 3. Feature-Specific Components (`src/features/*/components/`)

| Feature | Components | Status |
|---|---|---|
| `images` | `ImageStudio`, `ImageSettingsPanel`, `ImageStudioLoader`, `ImageProcessingGallery`, `MaskEditor` (`src/features/images/background-removal/components/mask-editor.tsx`) | **Implemented (Phase 03 + BG Removal & Preview Grid Upgrade)** |
| `audio` | `AudioStudio`, `AudioSettingsPanel`, `AudioEditSections`, `AudioStudioLoader` | **Implemented (Phase 04 + Modular Audio Editor Upgrade)** |
| `audio-extractor` | `VideoAudioExtractorStudio`, `VideoAudioSettingsPanel`, `VideoAudioExtractorLoader` | **Implemented (Composable Video Audio Extractor)** |
| `videos` | `VideoStudio`, `VideoSettingsPanel`, `VideoEligibilityCard`, `VideoStudioLoader`, `VideoBgMaskStudio` (`src/features/videos/background-removal/components/VideoBgMaskStudio.tsx`) | **Implemented (Phase 05 + BG Removal Rebuild)** |
| `frame-extractor` | `FrameExtractorStudio`, `FrameSettingsPanel`, `FrameViewportPreview`, `ExtractedFramesGallery`, `FrameExtractorLoader` | **Implemented (Composable Frame Extractor)** |
| `sprite-sheet` | `SpriteSheetStudio`, `SpriteFrameTray`, `SpriteAnimationRangesPanel`, `SpriteSheetCanvasStage`, `SpriteSettingsPanel`, `AutoSpritePipelinePanel`, `AutoSpriteLiveProgress`, `SpriteSheetLoader` | **Implemented (Sprite Sheet Studio + Multi-Batch Clips + Auto Video Pipeline)** |
| `batch-processing` | `UnifiedBatchStudio`, `BatchSettingsPanel`, `UnifiedBatchStudioLoader` | **Implemented (Phase 06)** |

---

**Related:** [Design System](DESIGN_SYSTEM.md) | [UI/UX Guidelines](UI_UX_GUIDELINES.md) | [Folder Structure](../architecture/FOLDER_STRUCTURE.md)
