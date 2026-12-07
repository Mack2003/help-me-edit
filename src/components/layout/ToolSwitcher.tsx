"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AudioLines,
  ChevronDown,
  FileAudio,
  FileImage,
  FileVideo,
  Film,
  Grid,
  Layers,
  Menu,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TOOL_ROUTES, type ToolNavItem } from "@/config/tools";
import { cn } from "@/lib/utilities/cn";

const TOOL_ICON_MAP = {
  "image-tools": FileImage,
  "audio-tools": FileAudio,
  "video-tools": FileVideo,
  "batch-converter": Layers,
  "frame-extractor": Film,
  "audio-extractor": AudioLines,
  "sprite-sheet": Grid,
} as const;

interface MegaGroup {
  title: string;
  ids: ToolNavItem["id"][];
}

const MEGA_MENU_GROUPS: MegaGroup[] = [
  {
    title: "Image & Sprites",
    ids: ["image-tools", "sprite-sheet"],
  },
  {
    title: "Video & Extraction",
    ids: ["video-tools", "frame-extractor", "audio-extractor"],
  },
  {
    title: "Audio & Batch",
    ids: ["audio-tools", "batch-converter"],
  },
];

function MegaToolItem({
  tool,
  active,
  onNavigate,
}: {
  tool: ToolNavItem;
  active: boolean;
  onNavigate: () => void;
}) {
  const Icon = TOOL_ICON_MAP[tool.id];
  return (
    <Link
      href={tool.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group flex items-start gap-2.5 rounded-xl border p-2.5 transition-colors",
        active
          ? "border-primary/50 bg-primary/10"
          : "border-transparent hover:border-border hover:bg-surface-elevated"
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
          active
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border bg-surface-elevated text-primary group-hover:border-primary/40"
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">{tool.label}</span>
          <Badge variant={active ? "primary" : "neutral"} className="shrink-0 text-[10px]">
            {tool.plannedPhase}
          </Badge>
        </div>
        <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
          {tool.description}
        </p>
      </div>
    </Link>
  );
}

/**
 * Responsive navigation replacing horizontal-scroll overflow:
 * - Desktop (>= lg): Hover-triggered (and click/keyboard accessible) Tools Mega Menu + quick links
 * - Mobile (< lg): Click-triggered categorized Tools Drawer
 */
export function DesktopToolsNav() {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const closeTimerRef = React.useRef<number | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const clearTimer = React.useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = React.useCallback(() => {
    clearTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 160);
  }, [clearTimer]);

  React.useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const activeTool = TOOL_ROUTES.find((t) => t.href === pathname);

  return (
    <nav
      aria-label="Media tools navigation"
      className="hidden items-center gap-1.5 lg:flex"
    >
      <div
        ref={containerRef}
        className="relative"
        onMouseEnter={() => {
          clearTimer();
          setOpen(true);
        }}
        onMouseLeave={scheduleClose}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="true"
          aria-controls="desktop-tools-mega-menu"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer",
            open || activeTool
              ? "border-primary/40 bg-surface-elevated text-foreground"
              : "border-border bg-surface text-foreground hover:bg-surface-elevated"
          )}
        >
          <span>Tools</span>
          {activeTool ? (
            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[11px] font-medium text-primary">
              {activeTool.shortLabel}
            </span>
          ) : null}
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 text-muted-foreground transition-transform duration-150",
              open && "rotate-180 text-primary"
            )}
            aria-hidden="true"
          />
        </button>

        {open ? (
          <div
            id="desktop-tools-mega-menu"
            role="region"
            aria-label="All media studios mega menu"
            className="absolute left-0 top-full z-50 w-[min(90vw,820px)] pt-2"
          >
            <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
              <div className="grid gap-4 p-5 md:grid-cols-3">
                {MEGA_MENU_GROUPS.map((group) => (
                  <div key={group.title} className="space-y-2">
                    <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {group.title}
                    </p>
                    <div className="space-y-1">
                      {group.ids.map((id) => {
                        const tool = TOOL_ROUTES.find((t) => t.id === id);
                        if (!tool) return null;
                        return (
                          <MegaToolItem
                            key={tool.id}
                            tool={tool}
                            active={pathname === tool.href}
                            onNavigate={() => setOpen(false)}
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-border bg-surface-elevated/60 px-5 py-3 text-xs">
                <span className="text-muted-foreground">
                  All studios run 100% locally in Web Workers, WebCodecs &amp; WASM.
                </span>
                <span className="font-mono text-[11px] text-primary">
                  Zero Remote Uploads
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <Link
        href="/batch-converter"
        aria-current={pathname === "/batch-converter" ? "page" : undefined}
        className={cn(
          "rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
          pathname === "/batch-converter"
            ? "bg-surface-elevated text-foreground border border-border"
            : "text-muted-foreground hover:text-foreground hover:bg-surface-elevated/60"
        )}
      >
        Batch Queue
      </Link>
    </nav>
  );
}

export function MobileToolsDrawer() {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="mobile-tools-mega-menu"
        aria-label={open ? "Close tools menu" : "Open tools menu"}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 cursor-pointer"
      >
        {open ? (
          <X className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        ) : (
          <Menu className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        )}
        <span>Tools</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-muted-foreground transition-transform duration-150",
            open && "rotate-180"
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          id="mobile-tools-mega-menu"
          role="region"
          aria-label="Mobile tools menu"
          className="absolute inset-x-0 top-full z-50 max-h-[calc(100vh-4rem)] overflow-y-auto border-b border-border bg-surface p-4 shadow-xl"
        >
          <div className="mx-auto max-w-6xl space-y-4">
            {MEGA_MENU_GROUPS.map((group) => (
              <div key={group.title} className="space-y-1.5">
                <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.title}
                </p>
                <div className="grid gap-1 sm:grid-cols-2">
                  {group.ids.map((id) => {
                    const tool = TOOL_ROUTES.find((t) => t.id === id);
                    if (!tool) return null;
                    return (
                      <MegaToolItem
                        key={tool.id}
                        tool={tool}
                        active={pathname === tool.href}
                        onNavigate={() => setOpen(false)}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
