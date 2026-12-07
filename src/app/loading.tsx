export default function RootLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-surface-elevated" />
      <div className="h-4 w-96 max-w-full animate-pulse rounded-md bg-surface-elevated" />
      <div className="h-52 w-full animate-pulse rounded-2xl border border-border bg-surface" />
    </div>
  );
}
