# Data Flow & Processing Lifecycle

## 1. End-to-End File Lifecycle

Every uploaded file moves through a deterministic state machine from ingestion to memory release:

```text
  [User Drops File]
         │
         ▼
  1. INGEST & MAGIC-BYTE VALIDATION (Main Thread, small header slice)
     ├─ Invalid signature / oversized / corrupt header ──► [Rejected (Inline Alert)]
     └─ Valid ──► Create QueueItem (status: "queued", optional lightweight thumbnail)
         │
         ▼
  2. OPTIONAL PRE-FLIGHT ANALYSIS (e.g., Video Eligibility Check)
     ├─ Probes codec, resolution, duration, GPU readiness
     └─ Blocked or Warning ──► Surface actionable guidance before queueing compute
         │
         ▼
  3. BOUNDED QUEUE SCHEDULER (src/lib/workers / batchOrchestrator)
     ├─ Waits if active concurrency >= device limit
     └─ Dispatches job -> status: "loading-engine" (if lazy WASM/model needed) -> "processing"
         │
         ▼
  4. WORKER / GPU EXECUTION
     ├─ Input File or Transferable ArrayBuffer passed to Worker
     ├─ Throttled progress events (stage + 0..100%) emitted back to UI
     ├─ On Cancel -> AbortSignal / cancel message -> release buffers -> status: "cancelled"
     └─ On Error  -> typed EngineError -> release buffers -> status: "failed" (Retryable)
         │
         ▼
  5. OUTPUT PACKAGING & PREVIEW
     ├─ Worker returns output Blob (or transferred ArrayBuffer wrapped as Blob)
     ├─ UI registers temporary object URL via tracked URL manager
     └─ status: "completed" -> Single Download or streamed into fflate ZIP
         │
         ▼
  6. RESOURCE CLEANUP
     └─ On item remove, re-run, clear queue, or route unmount -> URL.revokeObjectURL + null refs
```

---

## 2. Memory Ownership Rules

1. **Never Duplicate Large Files Unnecessarily:** Pass `File` handles (structured-cloneable without copying underlying disk bytes in modern browsers) into Web Workers whenever the engine supports `File` / `Blob.stream()` / `file.slice()`. Only read into `ArrayBuffer` when a specific WASM/demuxer API requires it, and transfer ownership (`[buffer]`) rather than cloning.
2. **Release Intermediate Buffers Immediately:** Workers must release decoded frames (`VideoFrame.close()`, `AudioData.close()`, `ImageBitmap.close()`) inside `try/finally` blocks on every frame/item.
3. **Tracked Object URLs:** Only create `URL.createObjectURL(blob)` when needed for preview or download, and track every active URL in a central cleanup hook so unmount or item removal revokes them deterministically.

---

**Related:** [Worker Architecture](WORKER_ARCHITECTURE.md) | [Security Standards](../engineering/SECURITY_STANDARDS.md) | [Performance Standards](../engineering/PERFORMANCE_STANDARDS.md)
