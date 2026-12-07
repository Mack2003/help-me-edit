import type { Metadata } from "next";
import { ToolSeoContent } from "@/components/shared/SeoStructuredData";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { buildToolMetadata } from "@/config/seo";
import { ImageStudioLoader } from "@/features/images/components/ImageStudioLoader";

export const metadata: Metadata = buildToolMetadata("image-tools");

export default function ImageToolsPage() {
  return (
    <>
      <ToolRouteShell
        title="Image Studio — Instant SSR Shell"
        description="Convert PNG, JPEG, WebP & AVIF, resize dimensions, run local AI background removal, and export ZIP archives."
        bundleNote="Loads only Image Studio + @jsquash + optional ONNX Worker"
        highlights={[
          "PNG / WebP / JPEG / AVIF Codecs",
          "On-Device AI BG Removal + Brush Refinement",
          "Responsive Bulk Preview Grid & ZIP Export",
        ]}
      >
        <ImageStudioLoader />
      </ToolRouteShell>
      <ToolSeoContent routeKey="image-tools" />
    </>
  );
}
