import {
  FILE_SIZE_LIMITS_BYTES,
  MAGIC_BYTE_HEADER_BYTES,
} from "@/config/limits";
import { sanitizeFilename } from "@/lib/archive/sanitizeFilename";
import type {
  EngineError,
  MediaFormat,
  MediaKind,
  ValidatedFileInfo,
} from "@/types/media";

export interface DetectedSignature {
  kind: MediaKind;
  format: MediaFormat;
  mime: string;
}

export type FileValidationResult =
  | { ok: true; file: ValidatedFileInfo }
  | { ok: false; fileName: string; error: EngineError };

function startsWithBytes(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  if (bytes.length < start + length) return "";
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += String.fromCharCode(bytes[start + i] ?? 0);
  }
  return out;
}

/**
 * Inspects file header bytes to identify verified media container/codec signatures.
 * Never trusts filename extensions or browser-reported file.type alone.
 */
export function detectMagicBytes(bytes: Uint8Array): DetectedSignature | null {
  if (bytes.length < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { kind: "image", format: "png", mime: "image/png" };
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { kind: "image", format: "jpeg", mime: "image/jpeg" };
  }

  // GIF: GIF87a / GIF89a
  const gifHeader = readAscii(bytes, 0, 6);
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return { kind: "image", format: "gif", mime: "image/gif" };
  }

  // RIFF containers: WEBP or WAVE
  if (readAscii(bytes, 0, 4) === "RIFF" && bytes.length >= 12) {
    const fourCc = readAscii(bytes, 8, 4);
    if (fourCc === "WEBP") {
      return { kind: "image", format: "webp", mime: "image/webp" };
    }
    if (fourCc === "WAVE") {
      return { kind: "audio", format: "wav", mime: "audio/wav" };
    }
  }

  // ISOBMFF ftyp boxes: AVIF, MP4, MOV, M4A/AAC
  if (bytes.length >= 12 && readAscii(bytes, 4, 4) === "ftyp") {
    const brand = readAscii(bytes, 8, 4);
    if (brand === "avif" || brand === "avis") {
      return { kind: "image", format: "avif", mime: "image/avif" };
    }
    if (brand === "qt  ") {
      return { kind: "video", format: "mov", mime: "video/quicktime" };
    }
    if (brand === "M4A " || brand === "M4B ") {
      return { kind: "audio", format: "aac", mime: "audio/mp4" };
    }
    // Common MP4 brands (isom, iso2, mp41, mp42, avc1, dash, etc.)
    return { kind: "video", format: "mp4", mime: "video/mp4" };
  }

  // EBML (Matroska / WebM): 1A 45 DF A3
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    // Search header slice for DocType string ("webm" vs "matroska")
    const headerAscii = readAscii(bytes, 0, Math.min(bytes.length, 64)).toLowerCase();
    if (headerAscii.includes("webm")) {
      return { kind: "video", format: "webm", mime: "video/webm" };
    }
    return { kind: "video", format: "mkv", mime: "video/x-matroska" };
  }

  // FLAC: "fLaC"
  if (readAscii(bytes, 0, 4) === "fLaC") {
    return { kind: "audio", format: "flac", mime: "audio/flac" };
  }

  // Ogg ("OggS"): Opus or Vorbis
  if (readAscii(bytes, 0, 4) === "OggS") {
    const headerAscii = readAscii(bytes, 0, Math.min(bytes.length, 64));
    if (headerAscii.includes("OpusHead")) {
      return { kind: "audio", format: "opus", mime: "audio/opus" };
    }
    return { kind: "audio", format: "ogg", mime: "audio/ogg" };
  }

  // MP3 with ID3v2 tag ("ID3") or MPEG-1/2 Layer III frame sync (FF FB / FF F3 / FF F2)
  if (
    readAscii(bytes, 0, 3) === "ID3" ||
    startsWithBytes(bytes, [0xff, 0xfb]) ||
    startsWithBytes(bytes, [0xff, 0xf3]) ||
    startsWithBytes(bytes, [0xff, 0xf2])
  ) {
    return { kind: "audio", format: "mp3", mime: "audio/mpeg" };
  }

  // AAC ADTS frame sync (FF F1 / FF F9)
  if (startsWithBytes(bytes, [0xff, 0xf1]) || startsWithBytes(bytes, [0xff, 0xf9])) {
    return { kind: "audio", format: "aac", mime: "audio/aac" };
  }

  return null;
}

/**
 * Validates an uploaded File against magic bytes, accepted media kinds, and size limits.
 */
export async function validateMediaFile(
  file: File,
  acceptedKinds: MediaKind[]
): Promise<FileValidationResult> {
  const sanitizedName = sanitizeFilename(file.name);

  if (file.size === 0) {
    return {
      ok: false,
      fileName: sanitizedName,
      error: {
        code: "CORRUPTED_MEDIA",
        message: `"${sanitizedName}" is empty (0 bytes).`,
        recoverable: false,
        suggestion: "Select a non-empty media file.",
      },
    };
  }

  let headerBytes: Uint8Array;
  try {
    const slice = file.slice(0, MAGIC_BYTE_HEADER_BYTES);
    const buffer = await slice.arrayBuffer();
    headerBytes = new Uint8Array(buffer);
  } catch {
    return {
      ok: false,
      fileName: sanitizedName,
      error: {
        code: "CORRUPTED_MEDIA",
        message: `Could not read "${sanitizedName}".`,
        recoverable: false,
      },
    };
  }

  const signature = detectMagicBytes(headerBytes);
  if (!signature) {
    return {
      ok: false,
      fileName: sanitizedName,
      error: {
        code: "INVALID_MAGIC_BYTES",
        message: `"${sanitizedName}" does not match a recognized image, audio, or video signature.`,
        recoverable: false,
        suggestion: "Verify the file is not corrupted or renamed from another file type.",
      },
    };
  }

  if (!acceptedKinds.includes(signature.kind)) {
    return {
      ok: false,
      fileName: sanitizedName,
      error: {
        code: "UNSUPPORTED_FORMAT",
        message: `"${sanitizedName}" is detected as ${signature.format.toUpperCase()} (${signature.kind}), which is not accepted in this tool.`,
        recoverable: false,
        suggestion: `Switch to the ${signature.kind} tools workspace or Batch Converter.`,
      },
    };
  }

  const maxBytes = FILE_SIZE_LIMITS_BYTES[signature.kind];
  if (file.size > maxBytes) {
    return {
      ok: false,
      fileName: sanitizedName,
      error: {
        code: "FILE_TOO_LARGE",
        message: `"${sanitizedName}" exceeds the browser safety ceiling for ${signature.kind} files.`,
        recoverable: false,
        suggestion: "Trim or split the file into smaller segments before processing.",
      },
    };
  }

  return {
    ok: true,
    file: {
      file,
      kind: signature.kind,
      detectedFormat: signature.format,
      detectedMime: signature.mime,
      sizeBytes: file.size,
      sanitizedName,
    },
  };
}
