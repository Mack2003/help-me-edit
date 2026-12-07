"use client";

import * as React from "react";
import { Cpu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { probeCapabilities } from "@/lib/capabilities/probeCapabilities";
import type { CapabilityProfile } from "@/types/media";

export function CapabilityNotice() {
  const [profile, setProfile] = React.useState<CapabilityProfile | null>(null);

  React.useEffect(() => {
    let active = true;
    probeCapabilities().then((res) => {
      if (active) setProfile(res);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!profile) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Checking local device capabilities...</span>
      </div>
    );
  }

  return (
    <div
      className="flex flex-wrap items-center gap-2 text-xs"
      aria-label="Detected browser processing capabilities"
    >
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="font-mono tabular-nums">{profile.hardwareConcurrency} cores</span>
      </span>
      <Badge variant={profile.webGpu ? "success" : "neutral"}>
        WebGPU: {profile.webGpu ? "Ready" : "CPU/GL Fallback"}
      </Badge>
      <Badge variant={profile.webCodecsVideo ? "success" : "warning"}>
        WebCodecs: {profile.webCodecsVideo ? "Ready" : "WASM Fallback"}
      </Badge>
      <Badge variant={profile.crossOriginIsolated ? "success" : "neutral"}>
        MT WASM: {profile.crossOriginIsolated ? "Isolated" : "Single-Thread"}
      </Badge>
    </div>
  );
}
