export function AppFooter() {
  return (
    <footer className="border-t border-border bg-surface py-6 text-xs text-muted-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>
          All media decoding, processing, and archiving execute locally in your browser. Zero files leave your device.
        </p>
        <p className="font-mono tabular-nums">On-Device • WebP, WASM, WebCodecs &amp; WebGPU</p>
      </div>
    </footer>
  );
}
