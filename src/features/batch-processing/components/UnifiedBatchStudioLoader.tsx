"use client";

import dynamic from "next/dynamic";

const UnifiedBatchStudioDynamic = dynamic(
  () => import("./UnifiedBatchStudio").then((mod) => mod.UnifiedBatchStudio),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-surface-elevated" />
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      </div>
    ),
  }
);

export function UnifiedBatchStudioLoader() {
  return <UnifiedBatchStudioDynamic />;
}
