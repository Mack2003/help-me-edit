"use client";

import type { MediaJob } from "@/types/media";
import { QueueItemCard } from "./QueueItemCard";

export interface QueueListProps {
  jobs: MediaJob[];
  onCancel?: (id: string) => void;
  onRetry?: (id: string) => void;
  onRemove?: (id: string) => void;
  onDownload?: (job: MediaJob) => void;
}

export function QueueList({
  jobs,
  onCancel,
  onRetry,
  onRemove,
  onDownload,
}: QueueListProps) {
  if (jobs.length === 0) return null;

  return (
    <div className="space-y-2.5" aria-label="Processing queue">
      {jobs.map((job) => (
        <QueueItemCard
          key={job.id}
          job={job}
          onCancel={onCancel}
          onRetry={onRetry}
          onRemove={onRemove}
          onDownload={onDownload}
        />
      ))}
    </div>
  );
}
