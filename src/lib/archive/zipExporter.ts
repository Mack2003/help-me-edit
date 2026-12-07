import { Zip, ZipDeflate, ZipPassThrough } from "fflate";
import { deduplicateFilename } from "@/lib/archive/sanitizeFilename";

export interface ZipEntryInput {
  filename: string;
  blob: Blob;
  /**
   * Already-compressed formats (PNG, JPEG, WebP, AVIF, MP4, WebM, MP3, Opus)
   * benefit from store mode (ZipPassThrough) to avoid wasting CPU.
   * Uncompressed formats (WAV, BMP) can set compress: true.
   */
  compress?: boolean;
}

export interface CreateZipOptions {
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

const STREAM_CHUNK_BYTES = 256 * 1024; // 256 KB streaming slices

/**
 * Streams media blobs into a valid ZIP archive using fflate without holding
 * uncompressed duplicates of every file in memory simultaneously.
 */
export async function createStreamingZip(
  entries: ZipEntryInput[],
  options: CreateZipOptions = {}
): Promise<Blob> {
  if (entries.length === 0) {
    throw new Error("Cannot create a ZIP archive from zero entries.");
  }

  const { signal, onProgress } = options;
  const totalBytes = entries.reduce((sum, entry) => sum + entry.blob.size, 0);
  let processedBytes = 0;

  return new Promise<Blob>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let aborted = false;

    const handleAbort = () => {
      aborted = true;
      reject(new DOMException("ZIP export cancelled", "AbortError"));
    };

    if (signal?.aborted) {
      handleAbort();
      return;
    }

    signal?.addEventListener("abort", handleAbort, { once: true });

    const zip = new Zip((err, data, final) => {
      if (aborted) return;
      if (err) {
        signal?.removeEventListener("abort", handleAbort);
        reject(err);
        return;
      }
      if (data.byteLength > 0) {
        chunks.push(data);
      }
      if (final) {
        signal?.removeEventListener("abort", handleAbort);
        const blobParts = chunks.map((chunk) => {
          const copy = new Uint8Array(chunk.byteLength);
          copy.set(chunk);
          return copy.buffer;
        });
        resolve(new Blob(blobParts, { type: "application/zip" }));
      }
    });

    const seenNames = new Set<string>();

    (async () => {
      try {
        for (const entry of entries) {
          if (aborted) return;

          const uniqueName = deduplicateFilename(entry.filename, seenNames);
          const streamEntry = entry.compress
            ? new ZipDeflate(uniqueName, { level: 6 })
            : new ZipPassThrough(uniqueName);

          zip.add(streamEntry);

          let offset = 0;
          const fileSize = entry.blob.size;

          if (fileSize === 0) {
            streamEntry.push(new Uint8Array(0), true);
          } else {
            while (offset < fileSize) {
              if (aborted) return;
              const end = Math.min(offset + STREAM_CHUNK_BYTES, fileSize);
              const sliceBuffer = await entry.blob.slice(offset, end).arrayBuffer();
              const isLastChunk = end >= fileSize;
              streamEntry.push(new Uint8Array(sliceBuffer), isLastChunk);
              offset = end;

              processedBytes += sliceBuffer.byteLength;
              if (totalBytes > 0) {
                onProgress?.(Math.min(99, Math.round((processedBytes / totalBytes) * 100)));
              }
            }
          }
        }

        if (!aborted) {
          zip.end();
          onProgress?.(100);
        }
      } catch (err) {
        if (!aborted) {
          signal?.removeEventListener("abort", handleAbort);
          reject(err);
        }
      }
    })();
  });
}
