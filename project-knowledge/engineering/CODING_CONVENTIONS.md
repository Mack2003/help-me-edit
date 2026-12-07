# Coding Conventions

## 1. TypeScript & Language Rules

- **Strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true` recommended. Zero `any` in production code (use `unknown` + narrowing).
- **Explicit Return Types on Public Boundaries:** Service functions, worker RPC helpers, and shared hooks declare explicit parameter and return types.
- **Discriminated Unions:** Model job states, worker events, and typed errors as discriminated unions rather than optional-property bags.

---

## 2. File & Naming Conventions

| Entity | Convention | Example |
|---|---|---|
| React components | `PascalCase.tsx` | `MediaDropzone.tsx`, `QueueItemCard.tsx` |
| Hooks | `camelCase.ts` starting with `use` | `useBatchQueue.ts`, `useObjectUrls.ts` |
| Services / utilities | `camelCase.ts` | `imageEngine.ts`, `magicBytes.ts` |
| Web Workers | `*.worker.ts` | `image.worker.ts`, `audio.worker.ts` |
| Tests | Co-located `*.test.ts(x)` or `tests/e2e/*.spec.ts` | `magicBytes.test.ts` |
| Constants / Config | `UPPER_SNAKE_CASE` for constants | `MAX_LIGHT_CONCURRENCY` |

---

## 3. React & Component Structure

- Keep components small and single-purpose; extract subcomponents or hooks before JSX exceeds ~150 lines.
- Separate business logic (workers, validation, byte formatting, queue reducers) out of JSX components.
- Use early returns to keep nesting shallow.
- Never duplicate logic across `images`, `videos`, and `audio` — promote shared queue, upload, validation, and ZIP helpers into `src/lib/` or `src/components/`.

---

## 4. Documentation & Comments

- Add concise docstrings to public services, worker contracts, and non-obvious helper functions.
- Comment *why* (e.g., "H.264 YUV420 encoders reject odd frame dimensions" or "FFmpeg singleton must be terminated on hard cancel"), not *what*.
- Preserve existing comments/docstrings unrelated to your change.

---

**Related:** [Module Relationships](../architecture/MODULE_RELATIONSHIPS.md) | [Testing Standards](TESTING_STANDARDS.md)
