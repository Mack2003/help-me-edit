import type { Metadata } from "next";
import { ToolSeoContent } from "@/components/shared/SeoStructuredData";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { buildToolMetadata } from "@/config/seo";
import { FrameExtractorLoader } from "@/features/frame-extractor/components/FrameExtractorLoader";

export const metadata: Metadata = buildToolMetadata("frame-extractor");

export default function FrameExtractorPage() {
  return (
    <>
      <ToolRouteShell
        title="Video Frame Extractor — Instant SSR Shell"
        description="Cut frames at custom FPS or frame-by-frame, crop & reframe aspect ratios interactively, and export PNG, WebP, JPEG, AVIF & ZIP."
        bundleNote="Loads only Frame Extractor + Mediabunny + @jsquash"
        highlights={[
          "Custom FPS + Single-Frame Steppers",
          "Square / Vertical / Banner / Custom Reframe",
          "Live Drag Focus Overlay + ZIP Export",
        ]}
      >
        <FrameExtractorLoader />
      </ToolRouteShell>
      <ToolSeoContent routeKey="frame-extractor" />
    </>
  );
}
