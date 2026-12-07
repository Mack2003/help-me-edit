export interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Displays the Help me EDIT filmstrip-and-wand brand icon inside a crisp
 * theme-resilient badge so the indigo-to-violet gradient stays high-contrast on
 * both light and dark headers.
 */
export function BrandLogo({ size = 32, className = "" }: BrandLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-indigo-500/20 bg-white p-1 shadow-xs dark:border-indigo-300/25 dark:bg-indigo-50 ${className}`}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/logo-mark.png"
        alt="Help me EDIT"
        width={size - 8}
        height={size - 8}
        className="h-full w-full object-contain"
      />
    </span>
  );
}
