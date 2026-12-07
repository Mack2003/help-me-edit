import type { Metadata } from "next";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { VideoAudioExtractorLoader } from "@/features/audio-extractor/components/VideoAudioExtractorLoader";

export const metadata: Metadata = {
  title: "Video Audio Extractor — Local Media Studio",
  description:
    "Extract audio tracks from MP4, WebM, MKV & MOV videos locally with lossless stream copy or full EQ, loudness normalization, denoise, trim, and MP3/Opus/WAV/FLAC encoding.",
};

export default function AudioExtractorPage() {
  return (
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
  );
}
