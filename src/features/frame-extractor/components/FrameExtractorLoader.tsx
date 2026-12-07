"use client";

import dynamic from "next/dynamic";

const FrameExtractorDynamic = dynamic(
  () => import("./FrameExtractorStudio").then((mod) => mod.FrameExtractorStudio),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-surface-elevated" />
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      </div>
    ),
  }
);

export function FrameExtractorLoader() {
  return <FrameExtractorDynamic />;
}
