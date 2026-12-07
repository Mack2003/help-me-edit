import type { MediaKind } from "@/types/media";

export interface ToolNavItem {
  id:
    | "image-tools"
    | "audio-tools"
    | "video-tools"
    | "batch-converter"
    | "frame-extractor"
    | "audio-extractor"
    | "sprite-sheet";
  href: string;
  label: string;
  shortLabel: string;
  description: string;
  acceptedKinds: MediaKind[];
  acceptedFormatsLabel: string;
  plannedPhase: string;
  imageSrc: string;
  imageAlt: string;
}

export const TOOL_ROUTES: ToolNavItem[] = [
  {
    id: "image-tools",
    href: "/image-tools",
    label: "Image Tools",
    shortLabel: "Images",
    description:
      "Convert PNG, JPEG, WebP, and AVIF, resize dimensions, compress quality, and remove backgrounds locally.",
    acceptedKinds: ["image"],
    acceptedFormatsLabel: "PNG, JPG, WebP, AVIF, GIF",
    plannedPhase: "WebP / AVIF + AI",
    imageSrc: "/images/sample-camera.webp",
    imageAlt: "Studio camera sample representing local image conversion and background removal",
  },
  {
    id: "audio-tools",
    href: "/audio-tools",
    label: "Audio Tools",
    shortLabel: "Audio",
    description:
      "Edit, normalize loudness, denoise, EQ, change speed/pitch, cut/trim, join or mix tracks, and convert MP3, Opus, WAV, FLAC & AAC.",
    acceptedKinds: ["audio"],
    acceptedFormatsLabel: "MP3, Opus, WAV, FLAC, AAC, OGG",
    plannedPhase: "FFmpeg.wasm",
    imageSrc: "/images/card-audio-studio.webp",
    imageAlt: "Anodized rotary studio dial and emerald soundwave ribbon",
  },
  {
    id: "video-tools",
    href: "/video-tools",
    label: "Video Tools",
    shortLabel: "Video",
    description:
      "Convert containers, resize resolution, adjust FPS, preserve audio, and analyze eligibility for background removal.",
    acceptedKinds: ["video"],
    acceptedFormatsLabel: "MP4, WebM, MKV, MOV",
    plannedPhase: "WebCodecs + AI",
    imageSrc: "/images/card-video-studio.webp",
    imageAlt: "Matte cinema lens elements and optical glass prism refracting light",
  },
  {
    id: "batch-converter",
    href: "/batch-converter",
    label: "Batch Converter",
    shortLabel: "Batch",
    description:
      "Queue multiple files with bounded concurrency, per-item progress, retry/cancel controls, and streaming ZIP export.",
    acceptedKinds: ["image", "audio", "video"],
    acceptedFormatsLabel: "Images, Audio & Video",
    plannedPhase: "Mixed Queue + ZIP",
    imageSrc: "/images/card-batch-studio.webp",
    imageAlt: "Isometric stack of translucent frosted slate and teal media tiles",
  },
  {
    id: "frame-extractor",
    href: "/frame-extractor",
    label: "Frame Extractor",
    shortLabel: "Frames",
    description:
      "Cut out frames from videos at any FPS, reframe or crop aspect ratios (1:1, 16:9, 9:16, banners, custom), and export optimized images or ZIP.",
    acceptedKinds: ["video"],
    acceptedFormatsLabel: "MP4, WebM, MKV, MOV -> WebP, JPG, PNG",
    plannedPhase: "FPS + Reframe",
    imageSrc: "/images/card-frame-extractor.webp",
    imageAlt: "Video timeline filmstrip extracting reframed image cards",
  },
  {
    id: "audio-extractor",
    href: "/audio-extractor",
    label: "Audio Extractor",
    shortLabel: "Audio Ext",
    description:
      "Extract audio tracks from MP4, WebM, MKV & MOV videos via lossless copy or edit with loudness normalization, EQ, denoise & trim.",
    acceptedKinds: ["video"],
    acceptedFormatsLabel: "MP4, WebM, MKV -> MP3, Opus, WAV",
    plannedPhase: "Demux + DSP",
    imageSrc: "/images/card-audio-extractor.webp",
    imageAlt: "Film frame reel lifting a luminous teal waveform prism",
  },
  {
    id: "sprite-sheet",
    href: "/sprite-sheet",
    label: "Sprite Sheet",
    shortLabel: "Sprites",
    description:
      "Pack individual images into custom-dimension sprite sheets, swap or reverse tiles, preview FPS loops, and export PNG/WebP, JSON & CSS.",
    acceptedKinds: ["image"],
    acceptedFormatsLabel: "PNG, WebP, JPG, AVIF -> Atlas + JSON",
    plannedPhase: "Atlas + Anim",
    imageSrc: "/images/card-sprite-sheet.webp",
    imageAlt: "Floating translucent smoked-glass grid tiles over a teal grid plane",
  },
];
