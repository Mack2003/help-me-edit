# SKILL 01 â€” Next.js Frontend Engineering

## 1. Purpose

Guide AI agents in building the Next.js App Router frontend for the local-first media processing platform with strict Server/Client Component boundaries, clean separation between UI and media-processing business logic, full TypeScript safety, accessibility, and resilient loading/error states.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Creating or editing routes, layouts, pages, metadata, or route-level `loading.tsx` / `error.tsx` under `src/app/`.
- Designing or modifying React components, custom hooks, dynamic imports, or client-side state.
- Configuring Next.js (`next.config.*`), HTTP headers (e.g., COOP/COEP when required), bundle splitting, or SEO/metadata.

## 3. Responsibilities

- Own App Router route hierarchy (`src/app/`), layouts, metadata, and SEO.
- Enforce Server Components by default; isolate interactive browser APIs (`File`, `Worker`, `Canvas`, `URL.createObjectURL`, WebGPU) inside minimal `"use client"` leaf or feature shell components.
- Implement code splitting and `next/dynamic` (`ssr: false` where browser-only) for heavy media studios and worker triggers.
- Provide explicit `Suspense` boundaries, error boundaries, and graceful degradation when browser APIs are unavailable.
- Maintain strict TypeScript types across props, route params, and feature hooks.

## 4. Engineering Principles

- **Server-First Shell, Client-Only Engines:** Marketing content, tool descriptions, navigation shells, and static guides render on the server; interactive uploaders, queues, and worker bridges live in focused Client Components.
- **Thin UI Components:** Components render state and emit user intents; processing orchestration lives in feature hooks/services (`src/features/*/hooks`, `src/features/*/services`), never inside JSX event handlers.
- **No Premature Client State Libraries:** Prefer local state, `useReducer`, or narrowly scoped feature context/stores over global monolithic state unless cross-route queue persistence demands it.
- **Version-Verified APIs:** Verify the exact installed Next.js and React version APIs (e.g., async `params`/`searchParams` in Next.js 15+, Tailwind CSS v4 `@theme inline` conventions) before writing code.

## 5. Implementation Standards

- Use semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<section>`, `<footer>`) and accessible interactive controls (keyboard navigation, `aria-live` regions for queue status updates, visible focus rings).
- Lazy-load heavy feature modules (`next/dynamic`) so initial route JS stays fast and does not download WASM/AI runtimes on landing pages.
- Provide deterministic loading skeletons (matching final layout dimensions to prevent CLS) and recoverable `ErrorBoundary` fallbacks for worker or codec crashes.
- Handle mobile, tablet, and desktop breakpoints cleanly without horizontal overflow.
- Never leak `blob:` URLs across component unmounts; revoke object URLs via cleanup effects or centralized resource managers.

## 6. Architecture Requirements

- `src/app/` contains route entries, metadata, layouts, and thin page wrappers that compose feature containers from `src/features/`.
- `src/components/` holds domain-agnostic or cross-feature reusable UI primitives and shared layout/upload/queue presentation components.
- `src/features/<domain>/components/` contains domain-specific UI bound to that feature's hooks and types.
- Dependency direction must flow downward: `app -> features -> components/lib`. `components/` and `lib/` MUST NOT import from `app/` or `features/`.

## 7. Things to Avoid

- Putting `"use client"` at the top of root layouts or entire route pages unnecessarily.
- Importing WASM codecs, `@imgly/background-removal`, `@ffmpeg/ffmpeg`, or worker files directly inside Server Components or top-level layout bundles.
- Writing media conversion, canvas drawing, or file parsing logic directly inside React components.
- Using unverified Next.js APIs from older/newer major versions without checking installed `package.json`.
- Leaving interactive controls without `disabled` / busy states, accessible labels, or keyboard support.

## 8. Required References

- [AGENTS.md](../../../AGENTS.md)
- [project-knowledge/architecture/TECH_STACK.md](../../../project-knowledge/architecture/TECH_STACK.md)
- [project-knowledge/architecture/FOLDER_STRUCTURE.md](../../../project-knowledge/architecture/FOLDER_STRUCTURE.md)
- [project-knowledge/engineering/CODING_CONVENTIONS.md](../../../project-knowledge/engineering/CODING_CONVENTIONS.md)

## 9. Expected Deliverables

- Properly structured App Router pages/layouts with accurate metadata and RSC/Client boundaries.
- Type-safe, accessible React components with separated hooks/services.
- Dynamic loading boundaries, Suspense fallbacks, and error boundaries.
- Verified responsive rendering and zero console/hydration warnings.

## 10. Validation Checklist

- [ ] Server Components used for static shells; `"use client"` pushed down to interactive boundaries.
- [ ] Heavy media/WASM modules dynamically imported and never bundled into initial landing route.
- [ ] `tsc --noEmit` and ESLint pass without errors or suppressed type safety (`any`).
- [ ] Keyboard navigation, screen-reader labels, and `aria-live` processing status verified.
- [ ] Responsive behavior verified across mobile (~390px), tablet, and desktop (~1440px).
- [ ] No hydration mismatches or leaked object URLs on unmount.

## 11. Related Project Memories

- [project-knowledge/architecture/SYSTEM_ARCHITECTURE.md](../../../project-knowledge/architecture/SYSTEM_ARCHITECTURE.md)
- [project-knowledge/architecture/MODULE_RELATIONSHIPS.md](../../../project-knowledge/architecture/MODULE_RELATIONSHIPS.md)
- [project-knowledge/design/DESIGN_SYSTEM.md](../../../project-knowledge/design/DESIGN_SYSTEM.md)
- [project-knowledge/design/COMPONENT_INVENTORY.md](../../../project-knowledge/design/COMPONENT_INVENTORY.md)
