"use client";

import * as React from "react";
import { AlertCircle, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { EngineError } from "@/types/media";

export interface ValidationRejection {
  id: string;
  fileName: string;
  error: EngineError;
}

export interface ValidationErrorBannerProps {
  rejections: ValidationRejection[];
  onDismiss: (id: string) => void;
  onDismissAll: () => void;
}

export function ValidationErrorBanner({
  rejections,
  onDismiss,
  onDismissAll,
}: ValidationErrorBannerProps) {
  if (rejections.length === 0) return null;

  return (
    <Alert variant="destructive" className="flex-col gap-2">
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>
            {rejections.length}{" "}
            {rejections.length === 1 ? "file was rejected" : "files were rejected"} during
            client-side signature verification
          </span>
        </div>
        {rejections.length > 1 ? (
          <Button variant="ghost" size="sm" onClick={onDismissAll}>
            Dismiss all
          </Button>
        ) : null}
      </div>

      <ul className="w-full space-y-1.5 text-xs">
        {rejections.map((item) => (
          <li
            key={item.id}
            className="flex items-start justify-between gap-2 rounded-lg bg-surface/60 px-2.5 py-1.5"
          >
            <div>
              <p className="font-medium text-foreground">{item.error.message}</p>
              {item.error.suggestion ? (
                <p className="text-muted-foreground">{item.error.suggestion}</p>
              ) : null}
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onDismiss(item.id)}
              aria-label={`Dismiss validation error for ${item.fileName}`}
              className="h-6 w-6 shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
    </Alert>
  );
}
