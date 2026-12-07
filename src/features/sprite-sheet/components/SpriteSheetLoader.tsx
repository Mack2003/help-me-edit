"use client";

import dynamic from "next/dynamic";

const SpriteSheetDynamic = dynamic(
  () => import("./SpriteSheetStudio").then((mod) => mod.SpriteSheetStudio),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_350px]">
          <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      </div>
    ),
  }
);

export function SpriteSheetLoader() {
  return <SpriteSheetDynamic />;
}
