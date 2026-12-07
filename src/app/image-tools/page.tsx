import type { Metadata } from "next";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { ImageStudioLoader } from "@/features/images/components/ImageStudioLoader";

export const metadata: Metadata = {
  title: "Image Studio — Convert, Resize, Compress & Remove Background",
  description:
    "Convert PNG, JPEG, WebP, and AVIF, resize dimensions, compress quality, and remove backgrounds locally in your browser.",
};

export default function ImageToolsPage() {
  return (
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
  );
}
