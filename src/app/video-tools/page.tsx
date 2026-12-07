import type { Metadata } from "next";
import { ToolSeoContent } from "@/components/shared/SeoStructuredData";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { buildToolMetadata } from "@/config/seo";
import { VideoStudioLoader } from "@/features/videos/components/VideoStudioLoader";

export const metadata: Metadata = buildToolMetadata("video-tools");

export default function VideoToolsPage() {
  return (
    <>
      <ToolRouteShell
        title="Video Studio — Instant SSR Shell"
        description="Transcode MP4, WebM, MKV & MOV via hardware WebCodecs or FFmpeg fallback, adjust FPS/resolution, and remove backgrounds locally."
        bundleNote="Loads only Video Studio + WebCodecs / Mediabunny / BG Worker"
        highlights={[
          "WebCodecs Hardware Acceleration",
          "AI + Chroma Key Video BG Removal",
          "Pre-Flight Eligibility Checks",
        ]}
      >
        <VideoStudioLoader />
      </ToolRouteShell>
      <ToolSeoContent routeKey="video-tools" />
    </>
  );
}
