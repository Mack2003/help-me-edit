import type { Metadata } from "next";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { AudioStudioLoader } from "@/features/audio/components/AudioStudioLoader";

export const metadata: Metadata = {
  title: "Audio Studio — Convert, Compress & Trim MP3, Opus, WAV, FLAC",
  description:
    "Convert MP3, Opus, WAV, FLAC, AAC, and OGG, adjust bitrate and sample rate, and trim audio tracks locally in your browser.",
};

export default function AudioToolsPage() {
  return (
    <ToolRouteShell
      title="Audio Studio — Instant SSR Shell"
      description="Edit, normalize loudness (LUFS), clean voice noise, adjust speed/pitch, cut/join/mix tracks, and convert MP3, Opus, WAV, FLAC & AAC."
      bundleNote="Loads only Audio Studio + lazy @ffmpeg/core WASM"
      highlights={[
        "Live Web Audio FX Preview",
        "Trim / Cut Middle / Join / Mix",
        "EBU R128 Loudness, EQ & Spectral Denoise",
      ]}
    >
      <AudioStudioLoader />
    </ToolRouteShell>
  );
}
