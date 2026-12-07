import type { Metadata } from "next";

export type SeoRouteKey =
  | "home"
  | "image-tools"
  | "audio-tools"
  | "audio-extractor"
  | "video-tools"
  | "frame-extractor"
  | "sprite-sheet"
  | "batch-converter";

export interface SeoFaqItem {
  question: string;
  answer: string;
}

export interface RouteSeoEntry {
  key: SeoRouteKey;
  path: string;
  title: string;
  description: string;
  keywords: string[];
  applicationCategory: string;
  featureList: string[];
  seoHeading: string;
  seoSummary: string;
  popularConversions: string[];
  faqs: SeoFaqItem[];
  priority: number;
  changeFrequency: "daily" | "weekly" | "monthly";
}

export const SITE_NAME = "Help me EDIT";
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://helpmeedit.app"
).replace(/\/+$/, "");

export const DEFAULT_OG_IMAGE = {
  url: "/brand/og-cover.png",
  width: 1200,
  height: 630,
  alt: "Help me EDIT — Private On-Device AI Background Remover, Video, Audio & Sprite Sheet Studio",
};

export const ROUTE_SEO: Record<SeoRouteKey, RouteSeoEntry> = {
  home: {
    key: "home",
    path: "/",
    title: "Help me EDIT — Free On-Device AI Background Remover, Video, Audio & Sprite Editor",
    description:
      "Remove image & video backgrounds with AI, convert WebP/AVIF/MP4/MP3/WAV, extract frames, normalize audio & build sprite sheets locally.",
    keywords: [
      "online media editor",
      "free AI background remover",
      "remove image background without upload",
      "online image converter WebP AVIF PNG",
      "online video converter MP4 WebM MKV",
      "AI video background remover no green screen",
      "online audio editor FFmpeg WASM",
      "audio loudness normalizer LUFS",
      "video frame extractor",
      "extract audio from video MP4 to MP3",
      "online sprite sheet generator",
      "auto video to sprite sheet generator",
      "client-side batch file converter ZIP",
      "privacy-first browser media toolkit",
    ],
    applicationCategory: "MultimediaApplication",
    featureList: [
      "On-Device AI Image Background Removal & Brush Matte Refinement",
      "Next-Gen WebP, AVIF, PNG & JPEG Image Conversion & Compression",
      "AI Video Background Removal & Transparent WebM Alpha Export",
      "MP4, WebM, MKV & MOV Video Conversion, Resize & FPS Control",
      "Audio Editor with LUFS Loudness Normalization, 3-Band EQ, Denoise & Join/Mix",
      "Video Audio Extractor with Lossless Stream Copy",
      "Video Frame Extractor with Aspect Reframing (1:1, 16:9, 9:16, Banners)",
      "Auto & Manual Sprite Sheet Generator with Serial Sorting, JSON Atlas & CSS",
      "Bounded Multi-Media Batch Queue with Streaming ZIP Export",
    ],
    seoHeading: "Private On-Device Media Processing, Conversion & AI Background Removal",
    seoSummary:
      "Help me EDIT runs dedicated WebAssembly, WebGPU, WebCodecs, and Web Audio engines locally in your browser. Zero files are ever uploaded to a remote server.",
    popularConversions: [
      "PNG / JPG to WebP & AVIF",
      "Photo & Video AI Background Removal",
      "MP4 / MKV / WebM to Transparent WebM",
      "MP4 to MP3 / WAV / Opus / FLAC",
      "Video to Serial Sprite Sheet PNG + JSON",
      "Batch Image, Audio & Video to ZIP",
    ],
    faqs: [
      {
        question: "Are my images, videos, or audio files uploaded to a server?",
        answer:
          "No. Help me EDIT processes 100% of files directly on your device inside sandboxed Web Workers using WebAssembly, WebGPU, WebCodecs, and Web Audio APIs. Zero media bytes leave your browser.",
      },
      {
        question: "Which image, audio, and video formats are supported?",
        answer:
          "Images support PNG, JPEG, WebP, AVIF, and animated/static GIF decoding; audio supports MP3, Opus, WAV, FLAC, AAC, and OGG; and video supports MP4, WebM, MKV, and MOV containers verified locally by magic bytes.",
      },
      {
        question: "Does Help me EDIT add watermarks or require an account?",
        answer:
          "No sign-up, no subscription paywall, and zero watermarks are added to converted images, transparent videos, extracted frames, normalized audio, or sprite sheets.",
      },
      {
        question: "Can I create a game-ready sprite sheet automatically from a video?",
        answer:
          "Yes. Open Sprite Sheet Generator and switch to Auto Sprite Sheet Generator to crop a video to 1:1 Square or custom aspect ratios, extract timed frames, remove backgrounds automatically, sort filenames serially, and export PNG/WebP + TexturePacker JSON + CSS.",
      },
    ],
    priority: 1.0,
    changeFrequency: "weekly",
  },
  "image-tools": {
    key: "image-tools",
    path: "/image-tools",
    title: "AI Image Background Remover, WebP & AVIF Converter, Compressor & Resizer",
    description:
      "Remove photo backgrounds with on-device AI, convert PNG/JPG to WebP & AVIF, compress for Core Web Vitals, resize dimensions, and export bulk ZIPs privately.",
    keywords: [
      "AI background remover",
      "remove image background online free",
      "transparent PNG maker",
      "convert PNG to WebP online",
      "JPG to AVIF converter",
      "bulk image compressor",
      "next-gen image format optimizer",
      "Core Web Vitals image optimizer",
      "batch image resizer Lanczos",
      "remove background without losing quality",
      "client-side photo cutout tool",
    ],
    applicationCategory: "DesignApplication",
    featureList: [
      "On-Device AI Background Removal (WebGPU + WASM Portrait & Product Models)",
      "Interactive Foreground/Background Mask Refinement Brush",
      "Lossy & Lossless WebP, AVIF, PNG & JPEG Encoding",
      "Bulk Preview Queue with Per-Image Progress & ZIP Export",
    ],
    seoHeading: "On-Device Image Optimization, Conversion & AI Cutouts",
    seoSummary:
      "Optimize product photos and portraits directly in your browser using @jsquash codecs, Lanczos3 resizing, and multi-stage local AI segmentation with edge decontamination.",
    popularConversions: [
      "PNG to WebP",
      "JPEG to AVIF",
      "Photo to Transparent PNG",
      "WebP / AVIF Bulk Resize + ZIP",
    ],
    faqs: [
      {
        question: "How does AI background removal preserve hair and crisp product edges?",
        answer:
          "Images run through local ORMBG or MODNet ONNX segmentation paired with guided alpha matte refinement and edge color decontamination, preserving original foreground RGB colors without halo spill.",
      },
      {
        question: "Why convert PNG or JPEG images to WebP and AVIF?",
        answer:
          "WebP and AVIF dramatically reduce image byte size while preserving visual detail and alpha transparency, boosting Largest Contentful Paint (LCP) and Core Web Vitals.",
      },
    ],
    priority: 0.9,
    changeFrequency: "weekly",
  },
  "audio-tools": {
    key: "audio-tools",
    path: "/audio-tools",
    title: "Online Audio Editor, LUFS Loudness Normalizer, Noise Remover, Joiner & Converter",
    description:
      "Normalize podcast loudness (EBU R128 LUFS), remove noise, apply 3-band EQ, cut/trim, join tracks & convert MP3, Opus, WAV, FLAC & AAC locally.",
    keywords: [
      "online audio editor",
      "audio loudness normalizer LUFS",
      "remove background noise from audio online",
      "free audio joiner merge MP3",
      "MP3 to WAV converter online",
      "convert WAV to Opus FLAC AAC",
      "podcast audio normalizer -14 LUFS",
      "audio speed and pitch changer online",
      "browser FFmpeg audio cutter",
      "online audio compressor equalizer",
    ],
    applicationCategory: "MultimediaApplication",
    featureList: [
      "EBU R128 Loudness Normalization (-14 LUFS / -16 LUFS Targets)",
      "Spectral Denoise & Silence Trimming",
      "Live Non-Destructive Web Audio FX Preview (Gain, 3-Band EQ, Filter, Compressor)",
      "Trim, Cut-Out Middle Section, Sequential Join (Concat) & Mix",
      "MP3, Opus, WAV, FLAC, AAC & OGG Transcoding via FFmpeg.wasm",
    ],
    seoHeading: "Browser-Native Audio Editing, DSP Mastering & Format Conversion",
    seoSummary:
      "Edit podcasts, music stems, and voiceovers privately using Web Audio live waveform preview and compiled FFmpeg WebAssembly codecs.",
    popularConversions: [
      "WAV to MP3 (320 kbps)",
      "FLAC to WAV / Opus",
      "Normalize Audio to -14 LUFS",
      "Join & Crossfade Multiple Audio Clips",
    ],
    faqs: [
      {
        question: "What LUFS loudness target should I choose for YouTube or Podcasts?",
        answer:
          "YouTube and Spotify streaming commonly target -14 LUFS integrated loudness, while Apple Podcasts and spoken-word podcasts typically target -16 LUFS with -1.5 dBTP true-peak ceiling.",
      },
      {
        question: "Can I preview EQ, compression, and speed changes before exporting?",
        answer:
          "Yes. Built-in Web Audio API DSP lets you audition Gain, 3-Band EQ, High/Low-Pass filters, Dynamics Compression, and Playback Speed in real time before encoding.",
      },
    ],
    priority: 0.9,
    changeFrequency: "weekly",
  },
  "audio-extractor": {
    key: "audio-extractor",
    path: "/audio-extractor",
    title: "Extract Audio from Video Online — MP4 to MP3, WAV, Opus & FLAC",
    description:
      "Extract audio tracks from MP4, WebM, MKV & MOV locally. Lossless copy or normalize LUFS, denoise, apply EQ & convert to MP3, WAV, Opus or FLAC.",
    keywords: [
      "extract audio from video online",
      "MP4 to MP3 converter no upload",
      "video audio extractor browser",
      "MKV to WAV audio ripper",
      "lossless audio track extractor",
      "strip audio from WebM MOV",
      "video to podcast audio normalizer",
    ],
    applicationCategory: "MultimediaApplication",
    featureList: [
      "Inspect Video Audio Streams (Codec, Sample Rate, Channels) via Mediabunny",
      "Zero-Loss Bitstream Copy Extraction (-c:a copy)",
      "Chained Audio Studio DSP: LUFS Normalization, Denoise, EQ & Trim",
      "Export MP3, WAV, Opus, FLAC, AAC or OGG On-Device",
    ],
    seoHeading: "Fast Lossless or Mastered Video Audio Extraction",
    seoSummary:
      "Demux multi-track audio directly from video containers without uploading gigabytes of video to external servers.",
    popularConversions: [
      "MP4 to MP3",
      "MOV / MKV to Lossless WAV",
      "WebM to Opus / AAC",
      "Video Dialogue to -16 LUFS Podcast Audio",
    ],
    faqs: [
      {
        question: "What is Lossless Stream Copy vs Re-Encoding?",
        answer:
          "Lossless Stream Copy demuxes the original compressed audio track bit-for-bit without re-encoding whenever no DSP edits or format changes are applied, completing in seconds.",
      },
      {
        question: "Can I remove background hiss while extracting audio from a video?",
        answer:
          "Yes. Enable Spectral Denoise, 3-Band EQ, or EBU R128 Normalization right in the Audio Extractor pipeline before saving your MP3 or WAV file.",
      },
    ],
    priority: 0.85,
    changeFrequency: "weekly",
  },
  "video-tools": {
    key: "video-tools",
    path: "/video-tools",
    title: "AI Video Background Remover & Online MP4 / WebM / MKV Converter",
    description:
      "Remove video backgrounds with AI without a green screen, export transparent WebM, convert MP4/WebM/MKV/MOV, resize resolution & compress FPS locally.",
    keywords: [
      "AI video background remover",
      "remove background from video without green screen",
      "transparent WebM alpha video maker",
      "online video converter MP4 WebM",
      "MKV to MP4 converter browser",
      "free video compressor no watermark",
      "resize video resolution FPS online",
      "chroma key video remover online",
    ],
    applicationCategory: "MultimediaApplication",
    featureList: [
      "Hardware WebCodecs & Mediabunny MP4 / WebM Transcoding",
      "On-Device AI & Foreground-Protected Chroma Key Video BG Removal",
      "Dual-Plane VP9 Transparent Alpha WebM Export",
      "Even-Dimension Resolution Scaling, FPS Control & Audio Preservation",
    ],
    seoHeading: "Client-Side Video Transcoding & AI Green-Screen / Transparent Cutouts",
    seoSummary:
      "Process MP4, WebM, MKV, and MOV clips locally with pre-flight hardware checks, live cutout mask inspection, and transparent VP9 WebM export.",
    popularConversions: [
      "WebM / MKV / MOV to MP4",
      "MP4 to Transparent Alpha WebM",
      "Compress & Downscale 1080p to 720p",
      "Green Screen & Natural Backdrop Cutout",
    ],
    faqs: [
      {
        question: "Can I remove a video background without a physical green screen?",
        answer:
          "Yes. Video Studio combines ORMBG neural keyframe segmentation, temporal tracking, guided alpha matting, and foreground-protected YCbCr chroma keying to isolate subjects on both natural and uniform backdrops.",
      },
      {
        question: "Which output format preserves transparent video backgrounds?",
        answer:
          "Transparent cutouts export as VP9 WebM with dual-plane alpha channel encoding, compatible with Chromium browsers, OBS overlays, and non-linear video editors.",
      },
    ],
    priority: 0.9,
    changeFrequency: "weekly",
  },
  "frame-extractor": {
    key: "frame-extractor",
    path: "/frame-extractor",
    title: "Video Frame Extractor — Cut Frames at Custom FPS & Aspect Ratio",
    description:
      "Extract high-resolution PNG, WebP, JPEG or AVIF frames from any video at custom FPS, crop or reframe 1:1, 16:9, 9:16, 4:5 or banners, and export ZIPs locally.",
    keywords: [
      "video frame extractor online",
      "extract frames from video as PNG WebP",
      "MP4 frame grabber browser",
      "crop video frames 1:1 square 9:16 vertical",
      "video to image sequence converter",
      "frame by frame video stepper download",
      "batch video frame extractor ZIP",
    ],
    applicationCategory: "MultimediaApplication",
    featureList: [
      "Custom FPS Cadence & Frame-by-Frame (-1/+1) Stepping",
      "Interactive Drag-Focus Aspect Reframing (1:1, 16:9, 9:16, 4:5, 3:1, Custom)",
      "Smart Crop, Fit/Pad & Stretch Geometry Presets",
      "WebP, JPEG, PNG & AVIF Quality Control + Bulk ZIP Download",
    ],
    seoHeading: "Precision Video Frame Grabber & Aspect Reframing Studio",
    seoSummary:
      "Extract exact video frames via hardware WebCodecs sampling with interactive aspect crop guides and multi-format image encoding.",
    popularConversions: [
      "MP4 to PNG Image Sequence (ZIP)",
      "16:9 Video to 1:1 Square / 9:16 Reels Stills",
      "WebM Frames to Lossless WebP / AVIF",
    ],
    faqs: [
      {
        question: "Can I resize or change aspect ratio while extracting video frames?",
        answer:
          "Yes. Choose Square (1:1), Vertical (9:16), Semi-Vertical (4:5), Horizontal (16:9), Banners (3:1 / 21:9), or Custom pixel dimensions and drag the focal overlay right over the live video.",
      },
      {
        question: "Which image formats are supported for extracted frames?",
        answer:
          "Frames can be encoded locally as WebP, JPEG, PNG, or AVIF with configurable compression quality, lossless mode, and one-click ZIP bundling.",
      },
    ],
    priority: 0.85,
    changeFrequency: "weekly",
  },
  "sprite-sheet": {
    key: "sprite-sheet",
    path: "/sprite-sheet",
    title: "Sprite Sheet Generator & Auto Video-to-Sprite Maker (AI BG Removal + JSON/CSS)",
    description:
      "Free sprite sheet packer & Auto Video-to-Sprite maker. Crop video 1:1, extract frames, remove backgrounds with AI, sort serials & export PNG/JSON/ZIP.",
    keywords: [
      "online sprite sheet generator",
      "auto video to sprite sheet generator",
      "sprite sheet maker with AI background removal",
      "MP4 to sprite sheet PNG JSON",
      "pixel art sprite sheet packer",
      "TexturePacker JSON CSS sprite generator",
      "batch sprite serial filename sorter",
      "game animation sprite sheet preview",
    ],
    applicationCategory: "DeveloperApplication",
    featureList: [
      "Manual Image Packer & Auto Video -> Crop -> BG Remove -> Sprite Sheet Pipeline",
      "Automatic Filename Serial Detection & Sequence Sorting (01, 02, 010)",
      "Live 3-Stage Extraction, Per-Frame BG Cutout Progress & Instant Canvas Updates",
      "Auto Grid, Custom Cols/Rows, Exact Sheet Pixels, 9-Point Anchor & Pixel-Art Crisp",
      "Animated FPS Loop Preview + PNG, WebP, AVIF, JSON Atlas, CSS & ZIP Export",
    ],
    seoHeading: "2D Game Sprite Sheet Packer & Automated Video Cutout Pipeline",
    seoSummary:
      "Pack individual sprite images with drag/click tile swapping or convert any video clip into an ordered transparent sprite atlas with live per-frame cutout progress.",
    popularConversions: [
      "MP4 / WebM Video to Transparent Sprite Sheet",
      "PNG Sequence to Packed Atlas + JSON & CSS",
      "WebP / AVIF Compact Game Texture Atlas",
    ],
    faqs: [
      {
        question: "How does Auto Sprite Sheet Generator convert a video into transparent sprites?",
        answer:
          "Upload a video, pick your crop ratio (Square 1:1 by default) and FPS, keep AI Background Removal enabled, and Help me EDIT automatically crops each frame, isolates the subject locally, names frames serially, and updates the live sprite sheet.",
      },
      {
        question: "How are uploaded sprite frames ordered automatically?",
        answer:
          "Built-in filename serial detection reads numeric sequence tokens across mixed text (such as 03, 30, 042, 0102) while preserving original import order for unnumbered filenames.",
      },
    ],
    priority: 0.9,
    changeFrequency: "weekly",
  },
  "batch-converter": {
    key: "batch-converter",
    path: "/batch-converter",
    title: "Batch Media Converter — Mixed Image, Audio & Video Queue + ZIP Export",
    description:
      "Convert multiple images, audio files, and videos together in one bounded browser queue with live progress, retry/cancel controls, and streaming ZIP download.",
    keywords: [
      "batch media converter online",
      "bulk file converter image audio video",
      "client-side batch file converter ZIP",
      "multi-format browser converter",
      "free bulk WebP MP3 MP4 converter",
    ],
    applicationCategory: "UtilitiesApplication",
    featureList: [
      "Unified Image, Audio & Video Routing Queue",
      "Bounded Worker Concurrency with Per-File Cancellation & Retry",
      "Cross-Checked Magic-Byte Validation",
      "Deduplicated Streaming fflate ZIP Archive Download",
    ],
    seoHeading: "Unified Multi-Media Batch Queue with Zero Memory Bloat",
    seoSummary:
      "Drop mixed images, audio clips, and videos into one local queue routed across dedicated domain Web Workers and bundled into streaming ZIP archives.",
    popularConversions: [
      "Mixed PNG + WAV + WebM to WebP + Opus + MP4 ZIP",
      "Bulk Audio & Image Optimization Bundle",
    ],
    faqs: [
      {
        question: "How does streaming ZIP export avoid crashing browser memory?",
        answer:
          "Completed files are archived via fflate streaming compression with deduplicated filenames and bounded worker queues, keeping RAM usage predictable.",
      },
    ],
    priority: 0.85,
    changeFrequency: "weekly",
  },
};

export function buildToolMetadata(key: SeoRouteKey): Metadata {
  const entry = ROUTE_SEO[key];
  const canonicalUrl = `${SITE_URL}${entry.path}`;

  return {
    title: key === "home" ? { absolute: entry.title } : entry.title,
    description: entry.description,
    keywords: entry.keywords,
    category: entry.applicationCategory,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: entry.title,
      description: entry.description,
      url: canonicalUrl,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: entry.title,
      description: entry.description,
      images: [DEFAULT_OG_IMAGE.url],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
  };
}
