import Link from "next/link";
import { Layers } from "lucide-react";
import { PrivacyBadge } from "./PrivacyBadge";
import { ThemeToggle } from "./ThemeToggle";
import { DesktopToolsNav, MobileToolsDrawer } from "./ToolSwitcher";

export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-sm">
      <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight text-foreground"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="hidden sm:inline">LocalMedia Studio</span>
            <span className="sm:hidden">LocalMedia</span>
          </Link>

          <DesktopToolsNav />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden sm:inline-flex">
            <PrivacyBadge />
          </span>
          <MobileToolsDrawer />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
