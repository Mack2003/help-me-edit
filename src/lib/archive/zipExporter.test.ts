import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { createStreamingZip } from "./zipExporter";

describe("createStreamingZip", () => {
  it("creates a valid, openable ZIP archive with deduplicated sanitized filenames", async () => {
    const fileA = new Blob(["hello image"], { type: "image/png" });
    const fileB = new Blob(["second image"], { type: "image/png" });

    const zipBlob = await createStreamingZip([
      { filename: "../evil/photo.png", blob: fileA },
      { filename: "photo.png", blob: fileB, compress: true },
    ]);

    expect(zipBlob.type).toBe("application/zip");
    expect(zipBlob.size).toBeGreaterThan(0);

    const buffer = await zipBlob.arrayBuffer();
    const extracted = unzipSync(new Uint8Array(buffer));
    expect(Object.keys(extracted).sort()).toEqual(["photo (1).png", "photo.png"]);
    expect(new TextDecoder().decode(extracted["photo.png"])).toBe("hello image");
    expect(new TextDecoder().decode(extracted["photo (1).png"])).toBe("second image");
  });

  it("throws when given zero entries", async () => {
    await expect(createStreamingZip([])).rejects.toThrow();
  });
});
