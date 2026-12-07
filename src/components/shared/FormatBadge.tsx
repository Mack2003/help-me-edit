import { Badge } from "@/components/ui/badge";
import type { MediaFormat } from "@/types/media";

export function FormatBadge({ format }: { format: MediaFormat | string }) {
  return (
    <Badge variant="neutral" className="font-mono uppercase tracking-wide">
      {format}
    </Badge>
  );
}
