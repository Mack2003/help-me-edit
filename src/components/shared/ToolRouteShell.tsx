import * as React from "react";
import { Lock } from "lucide-react";

export interface ToolRouteShellProps {
  title: string;
  description: string;
  highlights: string[];
  bundleNote: string;
  showShellCard?: boolean;
  children: React.ReactNode;
}

/**
 * Pure React Server Component shell delivering instant first-byte SSR metadata,
 * tool summary pills, and a structural Suspense skeleton while heavy client
 * libraries/WASM modules hydrate lazily inside their isolated chunk boundary.
 */
export function ToolRouteShell({
  title,
  description,
  highlights,
  bundleNote,
  showShellCard = true,
  children,
}: ToolRouteShellProps) {
  const suspenseFallback = (
    <div
      className={showShellCard ? "space-y-4 pb-8" : "mx-auto max-w-6xl space-y-4 px-4 py-8 sm:px-6"}
      aria-busy="true"
      aria-label={`Loading ${title} workspace`}
    >
      {!showShellCard ? (
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {title.replace(/\s*—\s*Instant SSR Shell$/i, "")}
          </h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      ) : (
        <div className="h-8 w-56 animate-pulse rounded-lg bg-surface-elevated" />
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="h-72 animate-pulse rounded-2xl border border-border bg-surface" />
        <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface" />
      </div>
    </div>
  );

  if (!showShellCard) {
    return <React.Suspense fallback={suspenseFallback}>{children}</React.Suspense>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pt-6 sm:px-6 sm:pt-8">
      <section className="rounded-2xl border border-border bg-surface/70 px-5 py-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 text-[11px] font-medium text-primary">
              <Lock className="h-3 w-3" aria-hidden="true" />
              On-Device SSR + Lazy Chunk
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {bundleNote}
            </span>
          </div>
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>

        {highlights.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-1.5 border-t border-border/60 pt-2.5">
            {highlights.map((item) => (
              <li
                key={item}
                className="rounded-md border border-border/80 bg-surface-elevated/60 px-2 py-0.5 text-[11px] text-muted-foreground"
              >
                {item}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <React.Suspense fallback={suspenseFallback}>
        {children}
      </React.Suspense>
    </div>
  );
}
