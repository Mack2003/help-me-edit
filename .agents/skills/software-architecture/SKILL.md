# SKILL 02 â€” Software Architecture

## 1. Purpose

Establish and protect a clean, modular, extensible software architecture so image, video, audio, and batch-processing capabilities scale cleanly over time without circular dependencies, duplicated pipelines, or tightly coupled UI/worker code.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Creating a new feature module, shared library, or processing engine.
- Designing or modifying worker protocols, queue orchestration, or cross-module interfaces.
- Adding external dependencies or refactoring directory boundaries.

## 3. Responsibilities

- Maintain strict separation between UI presentation, application state/hooks, domain services, processing engines, and Web Workers.
- Enforce unidirectional dependency rules across `app/`, `features/`, `components/`, `lib/`, and `workers/`.
- Define typed interfaces for jobs, capabilities, progress events, cancellation tokens, and structured errors.
- Ensure new tools (e.g., future PDF/GIF/subtitle or filter tools) plug into existing queue and engine abstractions without rewriting core infrastructure.

## 4. Engineering Principles

- **Feature-Sliced Cohesion:** Keep domain-specific UI, hooks, services, types, and worker adapters together inside `src/features/<domain>/`.
- **Shared Core Primitives:** Put cross-cutting media utilities, file validation, archive/ZIP generation, capability probing, and bounded queue scheduling in `src/lib/`.
- **Adapter Pattern for Processing Engines:** Wrap third-party libraries (`@jsquash/*`, `mediabunny`, `@ffmpeg/ffmpeg`, `@imgly/background-removal`, `longpipe`) behind internal engine interfaces so codecs/libraries can be swapped without touching UI components.
- **Explicit Error Modeling:** Return typed, user-actionable error codes (e.g., `UNSUPPORTED_FORMAT`, `CODEC_UNAVAILABLE`, `FILE_TOO_LARGE`, `CORRUPTED_MEDIA`, `CANCELLED`, `MEMORY_EXHAUSTED`) rather than raw library exceptions.
- **Simplicity Over Over-Engineering:** Introduce abstractions only when there are concrete shared consumers or clear isolation needs (e.g., worker boundary or replaceable codec backend).

## 5. Implementation Standards

- Every feature module (`images`, `videos`, `audio`, `batch-processing`) exposes a clean public surface via `types.ts` and `services/`, preventing deep cross-feature private imports.
- Worker messages use discriminated union types (`JobRequest`, `JobProgress`, `JobResult`, `JobError`, `JobCancel`) with explicit `jobId` correlation.
- Cancellation must propagate from UI -> queue scheduler -> worker/engine via `AbortSignal` or explicit cancel message, releasing allocated buffers/decoders immediately.
- Configuration tables (supported MIME types, magic-byte signatures, preset profiles, limits) live in `src/config/` or `src/lib/media/` as declarative data, not scattered `if/else` chains.

## 6. Architecture Requirements

- Enforced layer hierarchy:
  1. `src/app/` (Routes & composition)
  2. `src/features/` (Domain workflows: `images`, `videos`, `audio`, `batch-processing`)
  3. `src/components/` (Reusable UI components)
  4. `src/lib/` & `src/workers/` (Core engines, validation, archive, capabilities, worker runtimes)
  5. `src/types/` & `src/config/` (Shared contracts & declarative configuration)
- No circular dependencies between `features/*` or between `lib/*` modules.
- Batch processing coordinates generic `MediaJob` descriptors through an engine registry/dispatcher rather than duplicating per-domain queue logic.

## 7. Things to Avoid

- Importing directly from another feature's internal hooks or components (`features/videos` importing internals of `features/images`).
- Coupling React state directly to worker `postMessage` payloads without a typed service/bridge layer.
- Scattering format support checks across 10 different components instead of querying one shared capability/format registry.
- Adding duplicate libraries solving the same problem without an approved ADR in `ARCHITECTURAL_DECISIONS.md`.

## 8. Required References

- [project-knowledge/architecture/SYSTEM_ARCHITECTURE.md](../../../project-knowledge/architecture/SYSTEM_ARCHITECTURE.md)
- [project-knowledge/architecture/FOLDER_STRUCTURE.md](../../../project-knowledge/architecture/FOLDER_STRUCTURE.md)
- [project-knowledge/architecture/MODULE_RELATIONSHIPS.md](../../../project-knowledge/architecture/MODULE_RELATIONSHIPS.md)
- [project-knowledge/architecture/DATA_FLOW.md](../../../project-knowledge/architecture/DATA_FLOW.md)
- [project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md](../../../project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md)

## 9. Expected Deliverables

- Clean module boundaries with typed public interfaces and zero circular imports.
- Adapter/engine abstractions isolating third-party media libraries.
- Updated architecture and ADR documentation whenever boundaries or contracts change.

## 10. Validation Checklist

- [ ] Dependency graph flows strictly downward with zero circular imports.
- [ ] New media library is wrapped behind an internal service/adapter interface.
- [ ] Worker protocol uses discriminated unions with `jobId`, progress, error, and cancellation.
- [ ] Batch queue reuses shared job/queue abstractions rather than duplicating state machines.
- [ ] Architectural decisions affecting structure or shared contracts are recorded in `ARCHITECTURAL_DECISIONS.md`.

## 11. Related Project Memories

- [project-knowledge/architecture/WORKER_ARCHITECTURE.md](../../../project-knowledge/architecture/WORKER_ARCHITECTURE.md)
- [project-knowledge/architecture/TECH_STACK.md](../../../project-knowledge/architecture/TECH_STACK.md)
- [project-knowledge/engineering/CODING_CONVENTIONS.md](../../../project-knowledge/engineering/CODING_CONVENTIONS.md)
