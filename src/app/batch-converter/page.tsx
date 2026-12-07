import type { Metadata } from "next";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { UnifiedBatchStudioLoader } from "@/features/batch-processing/components/UnifiedBatchStudioLoader";

export const metadata: Metadata = {
  title: "Batch Converter — Multi-Media Queue & ZIP Export",
  description:
    "Convert images, audio, and video together in bounded browser queues with retry/cancel controls and streaming ZIP downloads.",
};

export default function BatchConverterPage() {
  return (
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
  );
}
