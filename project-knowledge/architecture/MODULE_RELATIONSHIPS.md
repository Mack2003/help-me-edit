# Module Relationships & Dependency Boundaries

## 1. Layer Dependency Matrix

Arrows (`A -> B`) indicate allowed imports (`A` may import from `B`). Reverse imports are **forbidden**.

```text
  src/app/ (Routes & Page Composition)
     │
     ├──► src/features/ (images, videos, audio, batch-processing)
     │       │
     │       ├──► src/components/ (Shared UI, upload, processing, media previews)
     │       │
     │       └──► src/lib/ (validation, capabilities, archive, worker RPC, media helpers)
     │               │
     │               └──► src/types/ & src/config/
     │
     └──► src/components/layout/ (Root shell, nav)
```

---

## 2. Strict Boundary Rules

| Module | Allowed Imports | Forbidden Imports |
|---|---|---|
| `src/app/*` | `features/*`, `components/*`, `config/*`, `types/*` | Direct raw worker/WASM imports inside Server Components |
| `src/features/images\|videos\|audio` | `components/*`, `lib/*`, `types/*`, `config/*` | Sibling features (`videos` must NOT import `images` internals) |
| `src/features/batch-processing` | `components/*`, `lib/*`, `types/*`, `config/*`, public engine interfaces of `images`/`videos`/`audio` | Internal UI components or private hooks of sibling features |
| `src/components/*` | `components/ui/*`, `lib/utilities/*`, `types/*`, `config/*` | `app/*`, `features/*`, heavy worker/WASM runtimes |
| `src/lib/*` | Other `lib/*` (acyclic), `types/*`, `config/*` | `app/*`, `features/*`, `components/*`, React (`react` hooks do not belong in `lib/`) |
| `src/types/*` & `src/config/*` | Pure TypeScript types/constants only | Everything above (`app`, `features`, `components`, `lib`) |

---

## 3. Extension Strategy for Future Tools

To add a new tool domain (e.g., `features/gif-tools` or `features/pdf-media`) without rewriting existing architecture:
1. Define format metadata & presets in `src/config/` and `src/lib/media/`.
2. Implement magic-byte signatures in `src/lib/file-validation/`.
3. Implement a `MediaEngine<TOptions>` adapter in `src/features/<new-tool>/services/` + worker in `workers/`.
4. Register the engine in `batch-processing/services/engineRegistry.ts` if batch-eligible.
5. Add a thin route in `src/app/<new-tool>/page.tsx` composing shared `Dropzone`, `QueueList`, and `DownloadBar` components.

---

**Related:** [System Architecture](SYSTEM_ARCHITECTURE.md) | [Folder Structure](FOLDER_STRUCTURE.md) | [Data Flow](DATA_FLOW.md)
