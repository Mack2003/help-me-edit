import { describe, expect, it, vi } from "vitest";
import { DEFAULT_BATCH_PROFILE } from "@/features/batch-processing/types";
import { BatchEngineRegistry } from "./engineRegistry";

describe("BatchEngineRegistry", () => {
  it("routes image, audio, and video jobs to their respective engines without duplicating pipelines", async () => {
    const registry = new BatchEngineRegistry(4);

    const imageSpy = vi
      .spyOn(
        registry as unknown as {
          getImageEngine: () => { enqueueJob: (...args: unknown[]) => Promise<unknown> };
        },
        "getImageEngine"
      )
      .mockReturnValue({
        enqueueJob: vi.fn().mockResolvedValue({
          buffer: new ArrayBuffer(8),
          outputFormat: "webp",
          outputMime: "image/webp",
          outputName: "pic.webp",
          width: 100,
          height: 100,
        }),
      });

    const audioSpy = vi
      .spyOn(
        registry as unknown as {
          getAudioEngine: () => { enqueueJob: (...args: unknown[]) => Promise<unknown> };
        },
        "getAudioEngine"
      )
      .mockReturnValue({
        enqueueJob: vi.fn().mockResolvedValue({
          blob: new Blob(["ok"], { type: "audio/opus" }),
          outputFormat: "opus",
          outputName: "clip.opus",
          durationSec: 2,
        }),
      });

    const videoSpy = vi
      .spyOn(
        registry as unknown as {
          getVideoEngine: () => { enqueueJob: (...args: unknown[]) => Promise<unknown> };
        },
        "getVideoEngine"
      )
      .mockReturnValue({
        enqueueJob: vi.fn().mockResolvedValue({
          blob: new Blob(["vid"], { type: "video/mp4" }),
          outputFormat: "mp4",
          outputName: "mov.mp4",
          width: 320,
          height: 240,
          durationSec: 1,
          usedFallbackEngine: "mediabunny-webcodecs",
        }),
      });

    const imgRes = await registry.runJob(
      "j1",
      {
        file: new File([new Uint8Array([1])], "pic.png"),
        kind: "image",
        detectedFormat: "png",
        detectedMime: "image/png",
        sizeBytes: 1,
        sanitizedName: "pic.png",
      },
      DEFAULT_BATCH_PROFILE,
      false,
      undefined
    );

    const audRes = await registry.runJob(
      "j2",
      {
        file: new File([new Uint8Array([2])], "clip.wav"),
        kind: "audio",
        detectedFormat: "wav",
        detectedMime: "audio/wav",
        sizeBytes: 1,
        sanitizedName: "clip.wav",
      },
      DEFAULT_BATCH_PROFILE,
      false,
      undefined
    );

    const vidRes = await registry.runJob(
      "j3",
      {
        file: new File([new Uint8Array([3])], "mov.webm"),
        kind: "video",
        detectedFormat: "webm",
        detectedMime: "video/webm",
        sizeBytes: 1,
        sanitizedName: "mov.webm",
      },
      DEFAULT_BATCH_PROFILE,
      false,
      undefined
    );

    expect(imageSpy).toHaveBeenCalledTimes(1);
    expect(audioSpy).toHaveBeenCalledTimes(1);
    expect(videoSpy).toHaveBeenCalledTimes(1);
    expect(imgRes.outputName).toBe("pic.webp");
    expect(audRes.outputName).toBe("clip.opus");
    expect(vidRes.outputName).toBe("mov.mp4");

    registry.dispose();
  });
});
