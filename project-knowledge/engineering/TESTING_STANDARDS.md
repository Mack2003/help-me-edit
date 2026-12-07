# Testing & Quality Assurance Standards

## 1. Verification Philosophy

A feature is **never** considered done because TypeScript compiles or `next build` succeeds. Every feature must pass automated tests and real browser verification before updating [Completed Features](../development/COMPLETED_FEATURES.md).

---

## 2. Test Pyramid (Phase 02+)

1. **Unit Tests (Vitest):**
   - Magic-byte file validation (valid headers, spoofed extensions, truncated headers).
   - ZIP filename sanitization and collision deduplication.
   - Dimension math (even-pixel rounding, aspect-ratio lock), trim range validation, and capability probing logic.
   - Queue scheduler concurrency bounds and state transitions (`queued -> processing -> completed/failed/cancelled`).
2. **Component & Integration Tests (Vitest + React Testing Library):**
   - Dropzone rejection/acceptance feedback.
   - Queue item actions: cancel, retry, remove, clear, individual download, bulk ZIP trigger.
   - Error boundaries, accessibility attributes (`aria-live`, keyboard focus, labels).
3. **Browser End-to-End Tests (Playwright):**
   - Real Web Worker / WASM / WebCodecs execution with tiny deterministic fixture files (`tests/fixtures/`).
   - Responsive layout verification at desktop (`1440px`), tablet (`768px`), and mobile (`390px`) with zero horizontal overflow.
   - Download integrity verification (non-empty output blob, valid magic bytes, openable ZIP).

---

## 3. Mandatory 11-Point Media Verification Matrix

Before marking any media feature complete, verify:
1. Supported input -> target format conversions produce valid playable/viewable files.
2. Unsupported formats fail cleanly before worker dispatch.
3. Corrupted / truncated / spoofed files fail gracefully with retry/remove options.
4. Large / high-dimension inputs trigger size/eligibility guards without tab crashes.
5. Batch queue respects concurrency caps and handles mixed success + failure.
6. Cancellation aborts active work cleanly and leaves queue usable.
7. Failed jobs retry cleanly without re-running succeeded jobs.
8. Object URLs and frame/buffer allocations clean up on remove/unmount.
9. Cross-browser compatibility checked (and unverified/unsupported browsers logged in [Known Issues](../development/KNOWN_ISSUES.md)).
10. Responsive layout & keyboard accessibility verified.
11. Single and ZIP downloads verified intact.

---

**Related:** [Security Standards](SECURITY_STANDARDS.md) | [Performance Standards](PERFORMANCE_STANDARDS.md) | [Completed Features](../development/COMPLETED_FEATURES.md)
