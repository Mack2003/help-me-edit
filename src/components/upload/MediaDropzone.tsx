"use client";

import * as React from "react";
import { UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utilities/cn";

export interface MediaDropzoneProps {
  acceptedFormatsLabel: string;
  acceptAttribute?: string;
  multiple?: boolean;
  disabled?: boolean;
  compact?: boolean;
  onFilesSelected: (files: File[]) => void;
}

export function MediaDropzone({
  acceptedFormatsLabel,
  acceptAttribute,
  multiple = true,
  disabled = false,
  compact = false,
  onFilesSelected,
}: MediaDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = React.useState(false);

  const emitFiles = (list: FileList | null) => {
    if (!list || list.length === 0 || disabled) return;
    onFilesSelected(Array.from(list));
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) setIsDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    emitFiles(event.dataTransfer.files);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition-colors duration-150",
        compact ? "px-4 py-5" : "px-6 py-10 sm:py-12",
        isDragging
          ? "border-primary bg-primary/5"
          : "border-border bg-surface hover:border-primary/50",
        disabled && "pointer-events-none opacity-60"
      )}
    >
      <input
        ref={inputRef}
        type="file"
        multiple={multiple}
        accept={acceptAttribute}
        disabled={disabled}
        className="sr-only"
        aria-label="Select media files from your device"
        onChange={(e) => {
          emitFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-elevated text-primary">
        <UploadCloud className="h-5 w-5" aria-hidden="true" />
      </div>

      <p className="mt-3 text-sm font-semibold text-foreground">
        {compact ? "Drop more files to add to queue" : "Drag & drop files here, or browse"}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Accepted: {acceptedFormatsLabel} • Verified locally by file signature
      </p>

      <div className="mt-4">
        <Button
          variant={compact ? "outline" : "default"}
          size={compact ? "sm" : "md"}
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          {compact ? "+ Add more files" : "Choose files"}
        </Button>
      </div>
    </div>
  );
}
