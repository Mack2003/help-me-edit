import { FormatBadge } from "@/components/shared/FormatBadge";
import { formatBytes, formatDuration } from "@/lib/utilities/format";
import type { ValidatedFileInfo } from "@/types/media";

export function MediaMetadataPill({ file }: { file: ValidatedFileInfo }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <FormatBadge format={file.detectedFormat} />
      <span className="font-mono tabular-nums">{formatBytes(file.sizeBytes)}</span>
      {file.width && file.height ? (
        <span className="font-mono tabular-nums">
          {file.width}×{file.height}
        </span>
      ) : null}
      {typeof file.durationSec === "number" ? (
        <span className="font-mono tabular-nums">{formatDuration(file.durationSec)}</span>
      ) : null}
    </div>
  );
}
