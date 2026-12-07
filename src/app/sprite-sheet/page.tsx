import type { Metadata } from "next";
import { ToolRouteShell } from "@/components/shared/ToolRouteShell";
import { SpriteSheetLoader } from "@/features/sprite-sheet/components/SpriteSheetLoader";

export const metadata: Metadata = {
  title: "Sprite Sheet Generator — Local Media Studio",
  description:
    "Pack individual images into custom-dimension sprite sheets, swap or reorder sprites, preview animations live, and export PNG/WebP + JSON Atlas + CSS locally.",
};

export default function SpriteSheetPage() {
  return (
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
  );
}
