import type { Metadata } from "next";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { FrameExtractorLoader } from "@/features/frame-extractor/components/FrameExtractorLoader";

export const metadata: Metadata = {
  title: "Video Frame Extractor — Local Media Studio",
  description:
    "Cut out video frames locally at custom FPS, reframe aspect ratios (1:1, 16:9, 9:16, banners, custom), adjust quality, and download WebP, JPEG, PNG, AVIF or ZIP.",
};

export default function FrameExtractorPage() {
  return (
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
  );
}
