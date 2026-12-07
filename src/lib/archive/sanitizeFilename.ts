const WINDOWS_RESERVED_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

/**
 * Sanitizes an untrusted filename for safe UI display and ZIP archive entry creation.
 * Neutralizes path traversal, drive prefixes, control characters, and reserved OS names.
 */
export function sanitizeFilename(rawName: string, fallback = "media-file"): string {
  // Strip any Unix or Windows directory segments first
  const basename = rawName.split(/[\\/]/).pop() ?? "";

  // Remove drive prefixes, control chars, and unsafe filesystem characters
  let cleaned = basename
    .replace(/^[a-zA-Z]:/, "")
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim();

  if (!cleaned) {
    cleaned = fallback;
  }

  const dotIdx = cleaned.lastIndexOf(".");
  const stem = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const ext = dotIdx > 0 ? cleaned.slice(dotIdx) : "";

  const safeStem = WINDOWS_RESERVED_NAMES.has(stem.toUpperCase())
    ? `${stem}_file`
    : stem;

  const combined = `${safeStem.slice(0, 180)}${ext.slice(0, 20)}`;
  return combined.replace(/[.\s]+$/, "") || fallback;
}

/**
 * Generates a unique filename within a batch archive while preserving extension.
 */
export function deduplicateFilename(name: string, seenNames: Set<string>): string {
  const safe = sanitizeFilename(name);
  if (!seenNames.has(safe.toLowerCase())) {
    seenNames.add(safe.toLowerCase());
    return safe;
  }

  const dotIdx = safe.lastIndexOf(".");
  const stem = dotIdx > 0 ? safe.slice(0, dotIdx) : safe;
  const ext = dotIdx > 0 ? safe.slice(dotIdx) : "";

  let counter = 1;
  while (counter < 10_000) {
    const candidate = `${stem} (${counter})${ext}`;
    if (!seenNames.has(candidate.toLowerCase())) {
      seenNames.add(candidate.toLowerCase());
      return candidate;
    }
    counter += 1;
  }

  const fallback = `${stem}_${Date.now()}${ext}`;
  seenNames.add(fallback.toLowerCase());
  return fallback;
}
