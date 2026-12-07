import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  FileAudio,
  FileImage,
  FileVideo,
  Film,
  Grid,
  Layers,
  Lock,
  Sparkles,
} from "lucide-react";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolSeoContent } from "@/components/shared/SeoStructuredData";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buildToolMetadata } from "@/config/seo";
import { TOOL_ROUTES } from "@/config/tools";

export const metadata: Metadata = buildToolMetadata("home");

const TOOL_ICONS = {
  "image-tools": FileImage,
  "audio-tools": FileAudio,
  "video-tools": FileVideo,
  "frame-extractor": Film,
  "audio-extractor": AudioLines,
  "batch-converter": Layers,
  "sprite-sheet": Grid,
} as const;

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-8 sm:px-6 sm:py-12">
      {/* Editorial Split Hero with Bounded Squircle Visual */}
      <section className="grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted-foreground">
            <Lock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Local-First Media Workspace • Zero Remote Uploads</span>
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl lg:text-[2.65rem] lg:leading-[1.15]">
            Edit, convert &amp; remove backgrounds — directly on your device.
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Remove image &amp; video backgrounds with AI, convert WebP, AVIF, MP4, MP3, Opus &amp;
            WAV, extract video frames, normalize LUFS audio, and generate sprite sheets inside
            isolated Web Workers with zero uploads.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/image-tools"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Open Image Studio</span>
            </Link>
            <Link
              href="/batch-converter"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-5 text-sm font-medium text-foreground transition-colors hover:bg-surface-elevated"
            >
              <span>Batch Queue</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="pt-1">
            <CapabilityNotice />
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-md lg:max-w-none">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[28px] border border-border bg-surface-elevated">
            <Image
              src="/images/hero-studio.webp"
              alt="Layered frosted glass media frames and optical aperture representing local studio processing"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 45vw"
              className="object-cover"
            />
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center justify-between gap-2 rounded-2xl border border-border/80 bg-surface/90 px-3.5 py-2.5 backdrop-blur-sm">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">WebAssembly + WebGPU</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  Off-main-thread Web Workers
                </p>
              </div>
              <Badge variant="primary" className="shrink-0 font-mono tabular-nums">
                0 KB uploaded
              </Badge>
            </div>
          </div>
        </div>
      </section>

      {/* Uniform 16:9 Media Studio Grid */}
      <section aria-label="Available media tool workspaces" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
              Media Studios
            </h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Dedicated browser workspaces tuned per media domain
            </p>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {TOOL_ROUTES.map((tool) => {
            const Icon = TOOL_ICONS[tool.id];
            return (
              <Link key={tool.id} href={tool.href} className="group block min-w-0 focus:outline-none">
                <Card className="flex h-full min-w-0 flex-col overflow-hidden transition-colors duration-150 group-hover:border-primary/60 group-focus-visible:border-primary">
                  <div className="p-3 pb-0">
                    <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-border/70 bg-surface-elevated">
                      <Image
                        src={tool.imageSrc}
                        alt={tool.imageAlt}
                        fill
                        loading="lazy"
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </div>
                  </div>

                  <CardHeader className="flex-1 space-y-2 pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-elevated text-primary">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <Badge variant="success" className="shrink-0 text-[10px]">
                        {tool.plannedPhase}
                      </Badge>
                    </div>
                    <CardTitle className="text-base">{tool.label}</CardTitle>
                    <CardDescription>{tool.description}</CardDescription>
                  </CardHeader>

                  <CardContent className="flex min-w-0 items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs">
                    <span className="min-w-0 truncate font-mono text-muted-foreground">
                      {tool.acceptedFormatsLabel}
                    </span>
                    <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 font-medium text-primary">
                      Open studio
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Context-Matched Shape Showcase: Portrait Arch + Product Squircle */}
      <section className="rounded-3xl border border-border bg-surface p-6 sm:p-8">
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <Badge variant="primary">Live in Image Studio</Badge>
            <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              WebP-first optimization &amp; on-device background removal
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
              Every visual asset on this site is served as optimized WebP (cutting ~3.4 MB of raw
              imagery down to ~260 KB). Try the exact same pipeline yourself inside Image Studio
              with built-in camera and portrait samples.
            </p>
            <div className="pt-1">
              <Link href="/image-tools">
                <Button size="md">
                  Try Image Studio Now
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-center gap-4 sm:gap-5">
            {/* Portrait subject uses an architectural top-arch / circular profile */}
            <div className="flex flex-col items-center gap-2">
              <div className="relative h-32 w-28 overflow-hidden rounded-t-full rounded-b-2xl border border-border bg-surface-elevated">
                <Image
                  src="/images/sample-portrait.webp"
                  alt="Studio portrait sample framed in portrait arch"
                  fill
                  loading="lazy"
                  sizes="112px"
                  className="object-cover"
                />
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                Portrait Cutout
              </span>
            </div>

            {/* Product object uses a 4:3 squircle frame */}
            <div className="flex flex-col items-center gap-2">
              <div className="relative h-28 w-36 overflow-hidden rounded-2xl border border-border bg-surface-elevated">
                <Image
                  src="/images/sample-camera.webp"
                  alt="Mirrorless camera sample framed in product squircle"
                  fill
                  loading="lazy"
                  sizes="144px"
                  className="object-cover"
                />
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                WebP / AVIF Studio
              </span>
            </div>
          </div>
        </div>
      </section>

      <ToolSeoContent routeKey="home" />
    </div>
  );
}
