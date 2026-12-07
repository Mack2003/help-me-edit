import * as React from "react";
import { cn } from "@/lib/utilities/cn";

export type AlertVariant = "info" | "warning" | "destructive" | "success";

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
}

const ALERT_VARIANTS: Record<AlertVariant, string> = {
  info: "border-border bg-surface-elevated text-foreground",
  warning: "border-warning/40 bg-warning/10 text-foreground",
  destructive: "border-destructive/40 bg-destructive/10 text-foreground",
  success: "border-success/40 bg-success/10 text-foreground",
};

export function Alert({ className, variant = "info", ...props }: AlertProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-3 rounded-xl border p-3.5 text-sm",
        ALERT_VARIANTS[variant],
        className
      )}
      {...props}
    />
  );
}
