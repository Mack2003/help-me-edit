# AGENTS.md — Root AI Engineering Instruction Manual

> **Scope:** Authoritative operating manual for every AI coding agent working in this repository.
> **Entry Point:** Always start by reading [project-knowledge/CENTRAL_MEMORY.md](project-knowledge/CENTRAL_MEMORY.md).

---

## 1. Project Identity & Core Mandate

This repository houses a **local-first browser media processing platform** for images, video, and audio (format conversion, compression, resizing, background removal/segmentation, audio trimming, and bounded batch processing with ZIP export).

- **Privacy & Local-First Guarantee:** User media MUST be processed on-device in the browser. Never upload user media to remote servers or external processing APIs unless explicitly authorized and documented.
- **Current Phase:** Consult [project-knowledge/development/DEVELOPMENT_STATUS.md](project-knowledge/development/DEVELOPMENT_STATUS.md) and [project-knowledge/development/IMPLEMENTATION_PLAN.md](project-knowledge/development/IMPLEMENTATION_PLAN.md) before acting. Do not jump ahead of the active phase without explicit user instruction.

---

## 2. Ten Mandatory Agent Rules

Every AI coding agent MUST follow these rules without exception:

1. **Read `CENTRAL_MEMORY.md` First:** Read [project-knowledge/CENTRAL_MEMORY.md](project-knowledge/CENTRAL_MEMORY.md) before starting any substantial work.
2. **Read Relevant Specialized Skills:** Consult [.agents/skills/README.md](.agents/skills/README.md) and read only the `SKILL.md` files relevant to your task's domain before modifying code or architecture.
3. **Understand Existing Architecture First:** Inspect [project-knowledge/architecture/SYSTEM_ARCHITECTURE.md](project-knowledge/architecture/SYSTEM_ARCHITECTURE.md), [FOLDER_STRUCTURE.md](project-knowledge/architecture/FOLDER_STRUCTURE.md), [MODULE_RELATIONSHIPS.md](project-knowledge/architecture/MODULE_RELATIONSHIPS.md), and existing code before creating new modules.
4. **Follow Established Coding Conventions:** Adhere strictly to [project-knowledge/engineering/CODING_CONVENTIONS.md](project-knowledge/engineering/CODING_CONVENTIONS.md) and domain engineering standards.
5. **Avoid Unnecessary Dependencies:** Never install new packages without checking [project-knowledge/architecture/TECH_STACK.md](project-knowledge/architecture/TECH_STACK.md), evaluating license/bundle/worker impact, and avoiding duplicate libraries.
6. **Preserve Existing Functionality:** Never overwrite, delete, or regress working features, configs, or unrelated documentation without understanding their purpose.
7. **Validate Changes with Appropriate Tests:** Follow [project-knowledge/engineering/TESTING_STANDARDS.md](project-knowledge/engineering/TESTING_STANDARDS.md). Never claim a feature works solely because TypeScript compiles or a build succeeds.
8. **Update Relevant Documentation After Implementation:** Update only the affected files under `project-knowledge/` immediately after verified changes. Never let memory silently drift out of sync.
9. **Record Important Architectural Decisions:** Document any decision affecting cross-module boundaries, worker protocols, dependencies, security headers, or data models in [project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md](project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md) **before** implementing it.
10. **Update Development Progress Accurately:** Never mark a feature completed in [COMPLETED_FEATURES.md](project-knowledge/development/COMPLETED_FEATURES.md) or [DEVELOPMENT_STATUS.md](project-knowledge/development/DEVELOPMENT_STATUS.md) until it has been implemented and verified.

---

## 3. Task Execution Protocol

### A. Before Implementing Any Feature or Change

1. **Understand Requirements:** Clarify inputs, supported formats, edge cases, privacy constraints, and failure modes.
2. **Read Central Memory & Relevant Skills:** Load `CENTRAL_MEMORY.md` and activate the domain skills listed in [.agents/skills/README.md](.agents/skills/README.md).
3. **Identify Affected Modules:** Map which `src/app/`, `src/features/`, `src/components/`, `src/lib/`, or `src/workers/` modules are impacted and verify dependency direction.
4. **Inspect Related Existing Code:** Read existing interfaces, types, hooks, workers, and tests in the affected slice before writing code.
5. **Identify Dependencies & Potential Conflicts:** Check codec/browser compatibility, COOP/COEP header impact, bundle size, licensing (e.g., AGPL/GPL vs MIT/Apache-2.0/MPL-2.0), and memory ceilings.
6. **Plan & Define Acceptance Criteria:** Write a concise implementation plan with explicit, testable acceptance criteria (including error states, cancellation, and cleanup).
7. **Pre-Record Architectural Decisions:** If the change alters architecture, tech stack, or shared contracts, log an ADR in `ARCHITECTURAL_DECISIONS.md` before proceeding.

### B. After Implementing Any Feature or Change

1. **Run Relevant Checks:** Execute type-checking, linting, unit/integration tests, and browser/runtime verification applicable to the changed modules.
2. **Inspect for Regressions:** Verify existing features, worker lifecycles, object URL cleanup, and responsive layouts remain intact.
3. **Verify the Feature End-to-End:** Test valid inputs, unsupported formats, corrupted files, large files, cancellation, and download/ZIP integrity as applicable.
4. **Update Project Memory (Targeted Updates Only):**
   - Architecture/folder/dependency changes -> `project-knowledge/architecture/*`
   - Feature status/next tasks/bugs -> `project-knowledge/development/*`
   - UI/design components -> `project-knowledge/design/*`
   - Security/performance/media/testing rules -> `project-knowledge/engineering/*`
   - Major choices & release notes -> `project-knowledge/decisions/*`
   - High-level index shifts -> `project-knowledge/CENTRAL_MEMORY.md`
5. **Record Incomplete Work & Known Issues:** Explicitly log any partial work, browser caveats, or unverified paths in [project-knowledge/development/KNOWN_ISSUES.md](project-knowledge/development/KNOWN_ISSUES.md).

---

## 4. Honesty & Verification Rules

- **Never invent completed work.** Only state file paths, symbol names, implemented behavior, and test results directly observed in this session.
- **Never pretend tests passed.** If tests were not run, or ran only partially/mocked, state the exact scope and any failures or skips.
- **Never fabricate browser/tool observations.** If a capability, URL, or browser matrix entry could not be verified, record it explicitly as unverified.
- **Do not rewrite all of `project-knowledge/` for a small change.** Update only the directly affected documents.

---

## 5. Quick Navigation

- **Central Memory Index:** [project-knowledge/CENTRAL_MEMORY.md](project-knowledge/CENTRAL_MEMORY.md)
- **Skill Discovery Index:** [.agents/skills/README.md](.agents/skills/README.md)
- **Implementation Roadmap:** [project-knowledge/development/IMPLEMENTATION_PLAN.md](project-knowledge/development/IMPLEMENTATION_PLAN.md)
- **Technology Decisions:** [project-knowledge/architecture/TECH_STACK.md](project-knowledge/architecture/TECH_STACK.md)
- **Architectural Decisions (ADRs):** [project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md](project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
