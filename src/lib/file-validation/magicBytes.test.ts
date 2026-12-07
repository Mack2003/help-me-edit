import { describe, expect, it } from "vitest";
import { detectMagicBytes, validateMediaFile } from "./magicBytes";

function bytesFromAscii(str: string, trailing: number[] = []): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(str.length + trailing.length);
  const arr = new Uint8Array(buffer);
  for (let i = 0; i < str.length; i += 1) {
    arr[i] = str.charCodeAt(i);
  }
  trailing.forEach((b, idx) => {
    arr[str.length + idx] = b;
  });
  return arr;
}

describe("detectMagicBytes", () => {
  it("detects PNG, JPEG, WebP, and AVIF signatures", () => {
    expect(
      detectMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toEqual({ kind: "image", format: "png", mime: "image/png" });

    expect(detectMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      kind: "image",
      format: "jpeg",
      mime: "image/jpeg",
    });

    expect(detectMagicBytes(bytesFromAscii("RIFF\x00\x00\x00\x00WEBP"))).toEqual({
      kind: "image",
      format: "webp",
      mime: "image/webp",
    });

    expect(detectMagicBytes(bytesFromAscii("\x00\x00\x00\x1cftypavif"))).toEqual({
      kind: "image",
      format: "avif",
      mime: "image/avif",
    });
  });

  it("detects MP4, WebM, WAV, FLAC, Opus, and MP3 signatures", () => {
    expect(detectMagicBytes(bytesFromAscii("\x00\x00\x00\x20ftypisom"))).toEqual({
      kind: "video",
      format: "mp4",
      mime: "video/mp4",
    });

    expect(
      detectMagicBytes(
        new Uint8Array([
          0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d,
        ])
      )
    ).toEqual({ kind: "video", format: "webm", mime: "video/webm" });

    expect(detectMagicBytes(bytesFromAscii("RIFF\x00\x00\x00\x00WAVE"))).toEqual({
      kind: "audio",
      format: "wav",
      mime: "audio/wav",
    });

    expect(detectMagicBytes(bytesFromAscii("fLaC\x00\x00\x00\x22"))).toEqual({
      kind: "audio",
      format: "flac",
      mime: "audio/flac",
    });

    expect(detectMagicBytes(bytesFromAscii("OggS\x00\x02OpusHead"))).toEqual({
      kind: "audio",
      format: "opus",
      mime: "audio/opus",
    });

    expect(detectMagicBytes(bytesFromAscii("ID3\x03\x00"))).toEqual({
      kind: "audio",
      format: "mp3",
      mime: "audio/mpeg",
    });
  });

  it("returns null for plain text or unknown binary headers", () => {
    expect(detectMagicBytes(bytesFromAscii("<html>not an image</html>"))).toBeNull();
    expect(detectMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();
  });
});

describe("validateMediaFile", () => {
  it("rejects spoofed extension files even when named .png", async () => {
    const fakePng = new File(["not really a png"], "payload.png", {
      type: "image/png",
    });
    const res = await validateMediaFile(fakePng, ["image"]);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("INVALID_MAGIC_BYTES");
    }
  });

  it("rejects empty files cleanly", async () => {
    const emptyFile = new File([], "empty.webp", { type: "image/webp" });
    const res = await validateMediaFile(emptyFile, ["image"]);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("CORRUPTED_MEDIA");
    }
  });

  it("rejects valid audio inside image-only workspace", async () => {
    const wavBytes = bytesFromAscii("RIFF\x24\x00\x00\x00WAVEfmt ");
    const wavFile = new File([wavBytes], "clip.wav", { type: "audio/wav" });
    const res = await validateMediaFile(wavFile, ["image"]);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("UNSUPPORTED_FORMAT");
    }
  });

  it("accepts valid PNG signature regardless of missing MIME", async () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const file = new File([pngBytes], "../dir/photo.png", { type: "" });
    const res = await validateMediaFile(file, ["image"]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.file.detectedFormat).toBe("png");
      expect(res.file.sanitizedName).toBe("photo.png");
    }
  });
});
