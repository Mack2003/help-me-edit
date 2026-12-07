import type { Metadata } from "next";
import { ToolSeoContent } from "@/components/shared/SeoStructuredData";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { buildToolMetadata } from "@/config/seo";
import { VideoAudioExtractorLoader } from "@/features/audio-extractor/components/VideoAudioExtractorLoader";

export const metadata: Metadata = buildToolMetadata("audio-extractor");

export default function AudioExtractorPage() {
  return (
    <>
      <ToolRouteShell
        title="Video Audio Extractor — Instant SSR Shell"
        description="Inspect video audio tracks with Mediabunny and demux losslessly or process with Audio Studio DSP before export."
        bundleNote="Loads only Mediabunny Probe + Audio Engine chunks"
        highlights={[
          "Multi-Track Audio Stream Selector",
          "Lossless Bitstream Copy (-c:a copy)",
          "Paired Audio Mastering & ZIP Export",
        ]}
      >
        <VideoAudioExtractorLoader />
      </ToolRouteShell>
      <ToolSeoContent routeKey="audio-extractor" />
    </>
  );
}
