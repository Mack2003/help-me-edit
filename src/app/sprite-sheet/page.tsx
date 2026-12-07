import type { Metadata } from "next";
import { ToolSeoContent } from "@/components/shared/SeoStructuredData";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { buildToolMetadata } from "@/config/seo";
import { SpriteSheetLoader } from "@/features/sprite-sheet/components/SpriteSheetLoader";

export const metadata: Metadata = buildToolMetadata("sprite-sheet");

export default function SpriteSheetPage() {
  return (
    <>
      <ToolRouteShell
        title="Sprite Sheet Generator"
        description="Combine frames into balanced grids or exact pixel atlases, swap individual tiles, preview FPS loops, and export PNG, WebP, JSON, CSS & ZIP."
        bundleNote="Loads only Sprite Sheet + @jsquash encoder chunks"
        showShellCard={false}
        highlights={[
          "Manual Upload & Auto Video-to-Sprite Pipeline",
          "Default Square (1:1) Video Crop + AI BG Removal",
          "Auto / Fixed Grid / Exact Sheet W×H",
          "Click-to-Swap & Serial Filename Sorting",
          "Live FPS Animation Preview & PNG / JSON / CSS / ZIP",
        ]}
      >
        <SpriteSheetLoader />
      </ToolRouteShell>
      <ToolSeoContent routeKey="sprite-sheet" />
    </>
  );
}
