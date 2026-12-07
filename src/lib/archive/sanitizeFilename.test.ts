import { describe, expect, it } from "vitest";
import { deduplicateFilename, sanitizeFilename } from "./sanitizeFilename";

describe("sanitizeFilename", () => {
  it("strips Unix and Windows path traversal segments", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("C:\\Users\\test\\..\\secret.png")).toBe("secret.png");
    expect(sanitizeFilename("/leading/slash/video.mp4")).toBe("video.mp4");
  });

  it("neutralizes Windows reserved device names", () => {
    expect(sanitizeFilename("CON.png")).toBe("CON_file.png");
    expect(sanitizeFilename("nul.mp3")).toBe("nul_file.mp3");
  });

  it("replaces unsafe characters and handles empty names", () => {
    expect(sanitizeFilename("photo<>:\"|?*.webp")).toBe("photo_______.webp");
    expect(sanitizeFilename("...")).toBe("media-file");
  });
});

describe("deduplicateFilename", () => {
  it("appends incremental counters on collision case-insensitively", () => {
    const seen = new Set<string>();
    expect(deduplicateFilename("photo.webp", seen)).toBe("photo.webp");
    expect(deduplicateFilename("photo.webp", seen)).toBe("photo (1).webp");
    expect(deduplicateFilename("PHOTO.WEBP", seen)).toBe("PHOTO (2).WEBP");
  });
});
