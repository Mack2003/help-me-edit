import type { Metadata } from "next";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { VideoStudioLoader } from "@/features/videos/components/VideoStudioLoader";

export const metadata: Metadata = {
  title: "Video Studio — Convert, Resize, Compress & Remove Background",
  description:
    "Convert MP4, WebM, MKV, and MOV, resize resolution, adjust FPS, preserve audio, and run eligibility checks before local background removal.",
};

export default function VideoToolsPage() {
  return (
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
  );
}
