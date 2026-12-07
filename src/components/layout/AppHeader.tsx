import Link from "next/link";
import { BrandLogo } from "./BrandLogo";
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
            <BrandLogo size={32} />
            <span className="whitespace-nowrap">Help me EDIT</span>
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
