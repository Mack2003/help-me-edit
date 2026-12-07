"use client";

import * as React from "react";
import { Info } from "lucide-react";
import { BatchSummaryBar } from "@/components/processing/BatchSummaryBar";
import { QueueList } from "@/components/processing/QueueList";
import { CapabilityNotice } from "@/components/shared/CapabilityNotice";
import { ToolErrorBoundary } from "@/components/shared/ToolErrorBoundary";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MediaDropzone } from "@/components/upload/MediaDropzone";
import {
  ValidationErrorBanner,
  type ValidationRejection,
} from "@/components/upload/ValidationErrorBanner";
import { validateMediaFile } from "@/lib/file-validation/magicBytes";
import type { MediaJob, MediaKind } from "@/types/media";

export interface Phase2WorkspaceShellProps {
  title: string;
  subtitle: string;
  acceptedKinds: MediaKind[];
  acceptedFormatsLabel: string;
  acceptAttribute: string;
  plannedPhaseLabel: string;
  plannedCapabilities: string[];
}

export function Phase2WorkspaceShell({
  title,
  subtitle,
  acceptedKinds,
  acceptedFormatsLabel,
  acceptAttribute,
  plannedPhaseLabel,
  plannedCapabilities,
}: Phase2WorkspaceShellProps) {
  const [jobs, setJobs] = React.useState<MediaJob[]>([]);
  const [rejections, setRejections] = React.useState<ValidationRejection[]>([]);

  const handleFilesSelected = async (files: File[]) => {
    const newJobs: MediaJob[] = [];
    const newRejections: ValidationRejection[] = [];

    for (const file of files) {
      const result = await validateMediaFile(file, acceptedKinds);
      if (result.ok) {
        newJobs.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          source: result.file,
          workloadTier: result.file.kind === "video" ? "heavy" : result.file.kind === "audio" ? "medium" : "light",
          options: {},
          status: "queued",
          progress: 0,
          createdAt: Date.now(),
        });
      } else {
        newRejections.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          fileName: result.fileName,
          error: result.error,
        });
      }
    }

    if (newJobs.length > 0) {
      setJobs((prev) => [...prev, ...newJobs]);
    }
    if (newRejections.length > 0) {
      setRejections((prev) => [...prev, ...newRejections]);
    }
  };

  return (
    <ToolErrorBoundary toolName={title}>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
          </div>
          <CapabilityNotice />
        </div>

        <Alert variant="info">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="text-xs leading-relaxed">
            <span className="font-semibold text-foreground">
              Phase 02 Foundation Workspace:
            </span>{" "}
            Local magic-byte file verification, metadata inspection, and bounded queue staging are
            active now. Processing engines for {title} are scheduled for{" "}
            <span className="font-semibold text-foreground">{plannedPhaseLabel}</span>.
          </div>
        </Alert>

        <ValidationErrorBanner
          rejections={rejections}
          onDismiss={(id) => setRejections((prev) => prev.filter((r) => r.id !== id))}
          onDismissAll={() => setRejections([])}
        />

        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <MediaDropzone
              acceptedFormatsLabel={acceptedFormatsLabel}
              acceptAttribute={acceptAttribute}
              compact={jobs.length > 0}
              onFilesSelected={handleFilesSelected}
            />

            <BatchSummaryBar
              jobs={jobs}
              onClearAll={() => setJobs([])}
            />

            <QueueList
              jobs={jobs}
              onRemove={(id) => setJobs((prev) => prev.filter((j) => j.id !== id))}
            />
          </div>

          <aside className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Planned Studio Controls</CardTitle>
                <CardDescription>
                  Scheduled for {plannedPhaseLabel} implementation
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <ul className="space-y-1.5 text-xs text-muted-foreground">
                  {plannedCapabilities.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </aside>
        </div>
      </div>
    </ToolErrorBoundary>
  );
}
