/**
 * Formats byte counts into compact, human-readable units suited for tabular-nums display.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unitIndex]}`;
}

/**
 * Formats byte counts explicitly in KB or MB (or GB+ for huge files) so
 * downloadable output summaries always show KB or MB clarity.
 */
export function formatFileSizeKbMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0.00 KB";
  const kb = bytes / 1024;
  if (kb < 1024) {
    const decimals = kb >= 100 ? 0 : kb >= 10 ? 1 : 2;
    return `${kb.toFixed(decimals)} KB`;
  }
  const units = ["MB", "GB", "TB"];
  let value = kb / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[unitIndex]}`;
}

/**
 * Formats seconds into mm:ss or hh:mm:ss timestamps.
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const totalSeconds = Math.floor(seconds);
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Computes percentage size delta between original and processed outputs.
 */
export function formatSizeDelta(originalBytes: number, outputBytes: number): {
  percentChange: number;
  label: string;
} {
  if (!Number.isFinite(originalBytes) || originalBytes <= 0 || !Number.isFinite(outputBytes)) {
    return { percentChange: 0, label: "0%" };
  }
  const diff = ((outputBytes - originalBytes) / originalBytes) * 100;
  const rounded = Math.round(diff);
  const sign = rounded > 0 ? "+" : "";
  return {
    percentChange: rounded,
    label: `${sign}${rounded}%`,
  };
}
