import type { Metadata } from "next";
import { ToolSeoContent } from "@/components/shared/SeoStructuredData";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { buildToolMetadata } from "@/config/seo";
import { UnifiedBatchStudioLoader } from "@/features/batch-processing/components/UnifiedBatchStudioLoader";

export const metadata: Metadata = buildToolMetadata("batch-converter");

export default function BatchConverterPage() {
  return (
    <>
      <ToolRouteShell
        title="Batch Converter — Instant SSR Shell"
        description="Process mixed images, audio, and videos concurrently in bounded queues and export deduplicated streaming ZIP archives."
        bundleNote="Lazily initializes domain engines per queued file type"
        highlights={[
          "Mixed Image + Audio + Video Routing",
          "Bounded Concurrency & Cancellation",
          "Streaming fflate ZIP Archive",
        ]}
      >
        <UnifiedBatchStudioLoader />
      </ToolRouteShell>
      <ToolSeoContent routeKey="batch-converter" />
    </>
  );
}
