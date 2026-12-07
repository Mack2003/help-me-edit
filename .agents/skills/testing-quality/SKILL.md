# SKILL 07 â€” Testing and Quality Assurance

## 1. Purpose

Guarantee real-world correctness, browser compatibility, error resilience, memory safety, accessibility, and output integrity across every UI component and media-processing pipeline.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Implementing any new feature, bug fix, worker pipeline, or UI component.
- Modifying file validation, codec selection, queue scheduling, ZIP archiving, or error handling.
- Preparing a phase milestone or verifying regressions before updating `COMPLETED_FEATURES.md`.

## 3. Responsibilities

- Define and execute layered test coverage:
  1. **Unit tests:** Pure utilities, magic-byte validation, filename sanitization, format/preset config, dimension math, queue state machine.
  2. **Component & Integration tests:** Upload dropzone, settings controls, batch queue actions (retry, cancel, remove, bulk download), error boundaries, accessibility roles.
  3. **Browser / End-to-End tests:** Real browser execution (Chromium/Firefox/WebKit where supported) verifying actual WASM/WebCodecs/Worker processing, cancellation, responsive viewports, and downloadable output integrity.
- Maintain synthetic/minimal test media fixtures (valid, unsupported, spoofed-extension, corrupted/truncated, large/high-res).
- Verify that every test genuinely exercises the real requirement without relaxing assertions to force passes.

## 4. Engineering Principles

- **Compilation Is Not Verification:** `tsc` and `next build` prove syntax and bundling only â€” never behavior, codec compatibility, or visual layout.
- **Test Failure Modes First:** Media apps fail most often on corrupted inputs, odd video dimensions, missing audio tracks, unsupported browser codecs, mid-job cancellation, and batch partial failures. Test these explicitly.
- **Honest Reporting:** Report exact commands run, pass/fail/skip counts, and any browser engines or codecs that were *not* tested in the current environment.

## 5. Implementation Standards

Every media feature MUST be validated against this 11-point matrix before being marked completed:
1. **Supported input formats:** Each advertised input format converts cleanly to each advertised target format.
2. **Unsupported formats:** Rejected cleanly with actionable message before entering processing.
3. **Corrupted / spoofed files:** Truncated headers or renamed `.txt`/`.bin` files fail gracefully without crashing workers or UI.
4. **Large / high-dimension files:** Handled within configured memory limits or rejected/warned cleanly via pre-flight checks.
5. **Batch processing:** Multi-file queue runs bounded, handles mixed success + failure, and reports accurate per-item and overall progress.
6. **Cancellation:** Cancelling an active job stops work promptly, transitions state to `cancelled`, and allows subsequent jobs to run.
7. **Failed processing & Retry:** Failed items expose retry without wiping successful items in the batch.
8. **Resource cleanup:** Object URLs revoked on remove/clear/unmount; workers clean up frames/buffers.
9. **Browser compatibility:** Tested across target browsers (or explicitly documented in `KNOWN_ISSUES.md` if an engine lacks support/couldn't be run locally).
10. **Responsive layouts:** Verified at mobile (~390px), tablet (~768px), and desktop (~1440px) with zero horizontal overflow.
11. **Download integrity:** Single downloads and ZIP downloads open cleanly and contain valid media matching requested format/settings.

## 6. Architecture Requirements

- Test files live cleanly beside modules (`*.test.ts(x)`) or in dedicated `tests/e2e/` and `tests/fixtures/` directories (once Phase 02 initializes the app).
- Keep real media fixtures tiny (a few KB) and deterministic, stored in repo fixtures rather than fetched from external URLs during CI.

## 7. Things to Avoid

- Marking a feature complete in `COMPLETED_FEATURES.md` based solely on mocked worker stubs without testing the real worker/codec pipeline.
- Silencing failing tests with `skip`, broad `try/catch`, or weakened assertions.
- Claiming cross-browser support (e.g., Safari WebCodecs or Firefox) without verifying or consulting documented compatibility probes.

## 8. Required References

- [project-knowledge/engineering/TESTING_STANDARDS.md](../../../project-knowledge/engineering/TESTING_STANDARDS.md)
- [project-knowledge/development/KNOWN_ISSUES.md](../../../project-knowledge/development/KNOWN_ISSUES.md)
- [project-knowledge/development/COMPLETED_FEATURES.md](../../../project-knowledge/development/COMPLETED_FEATURES.md)

## 9. Expected Deliverables

- Automated unit/component/E2E tests covering happy paths and failure modes.
- Verified manual/browser test checklist results for media outputs and responsive layouts.
- Accurate status and known-issues updates.

## 10. Validation Checklist

- [ ] Type-check, lint, unit, and component tests pass after final edit.
- [ ] All applicable items in the 11-point media validation matrix tested and observed passing.
- [ ] Any untested browser or hardware path (e.g., WebGPU on Safari) explicitly logged rather than assumed.

## 11. Related Project Memories

- [project-knowledge/engineering/SECURITY_STANDARDS.md](../../../project-knowledge/engineering/SECURITY_STANDARDS.md)
- [project-knowledge/engineering/PERFORMANCE_STANDARDS.md](../../../project-knowledge/engineering/PERFORMANCE_STANDARDS.md)
