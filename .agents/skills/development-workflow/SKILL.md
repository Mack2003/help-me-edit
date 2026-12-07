# SKILL 08 â€” Development Workflow and Project Memory

## 1. Purpose

Keep engineering execution disciplined across phases and ensure the Central AI Memory System (`project-knowledge/`) remains accurate, concise, interconnected, and free of stale or duplicated documentation.

## 2. Activation Conditions

Activate this skill whenever a task involves:
- Planning a new feature, phase, or multi-file refactor.
- Recording architectural decisions (ADRs) or updating roadmap/status documents.
- Closing out any implementation task to synchronize `project-knowledge/`.

## 3. Responsibilities

- Enforce the before-task and after-task workflow defined in [AGENTS.md](../../../AGENTS.md).
- Maintain single-source-of-truth boundaries across `project-knowledge/` so information is linked, not duplicated.
- Record Architectural Decision Records (ADRs) before cross-cutting structural changes are implemented.
- Track real progress honestly in `DEVELOPMENT_STATUS.md`, `COMPLETED_FEATURES.md`, `KNOWN_ISSUES.md`, `NEXT_TASKS.md`, and `CHANGELOG.md`.

## 4. Engineering Principles

- **Targeted Updates Only:** Never rewrite unrelated memory files after a small task. Update only the documents directly affected by the change.
- **Link, Don't Duplicate:** Each document owns a specific slice of truth. Cross-reference with relative Markdown links instead of copying paragraphs between files.
- **Truthful Progress Tracking:** Only verified, tested features belong in `COMPLETED_FEATURES.md`. Partial or blocked work belongs in `DEVELOPMENT_STATUS.md` and `KNOWN_ISSUES.md`.
- **Phase Discipline:** Respect the phased implementation plan unless the user explicitly reprioritizes phases.

## 5. Implementation Standards

- **Before Task:**
  1. Read `project-knowledge/CENTRAL_MEMORY.md`.
  2. Read relevant domain `SKILL.md` files (per `.agents/skills/README.md`).
  3. Inspect affected code and related memory docs.
  4. Write a concise plan + acceptance criteria.
  5. Log an ADR first if architecture/stack/contracts change.
- **After Task:**
  1. Verify checks/tests and record exact observed results.
  2. Update `COMPLETED_FEATURES.md` (only verified features), `NEXT_TASKS.md`, `DEVELOPMENT_STATUS.md`, and `KNOWN_ISSUES.md`.
  3. Update `ARCHITECTURE` / `DESIGN` / `ENGINEERING` docs only if contracts, structure, components, or standards changed.
  4. Append a concise entry to `project-knowledge/decisions/CHANGELOG.md` for meaningful milestones.
  5. Update `CENTRAL_MEMORY.md` only if phase, tech stack, high-level priorities, or document links changed.

## 6. Architecture Requirements

- Preserve the exact `project-knowledge/` taxonomy (`product/`, `architecture/`, `development/`, `design/`, `engineering/`, `decisions/`).
- Every relative Markdown link between `project-knowledge/` documents must resolve cleanly with zero broken paths.

## 7. Things to Avoid

- Rewriting `CENTRAL_MEMORY.md` into a giant encyclopedia that duplicates every sub-document.
- Marking roadmap items done when only scaffolding or UI stubs exist.
- Skipping ADR documentation when introducing a new dependency, changing worker protocols, or altering security headers.
- Leaving `KNOWN_ISSUES.md` empty when real browser caveats, missing tests, or unverified flows exist.

## 8. Required References

- [AGENTS.md](../../../AGENTS.md)
- [project-knowledge/CENTRAL_MEMORY.md](../../../project-knowledge/CENTRAL_MEMORY.md)
- [project-knowledge/development/IMPLEMENTATION_PLAN.md](../../../project-knowledge/development/IMPLEMENTATION_PLAN.md)
- [project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md](../../../project-knowledge/decisions/ARCHITECTURAL_DECISIONS.md)

## 9. Expected Deliverables

- Clear pre-implementation plans with acceptance criteria.
- Accurate, minimal, link-verified updates to `project-knowledge/` and `CHANGELOG.md`.

## 10. Validation Checklist

- [ ] Only directly affected `project-knowledge/` documents were updated.
- [ ] All relative Markdown links resolve to existing files.
- [ ] `COMPLETED_FEATURES.md` reflects only verified functionality.
- [ ] Any architectural or stack change has a corresponding ADR entry.
- [ ] `NEXT_TASKS.md` and `KNOWN_ISSUES.md` accurately reflect the post-task state.

## 11. Related Project Memories

- [project-knowledge/development/DEVELOPMENT_STATUS.md](../../../project-knowledge/development/DEVELOPMENT_STATUS.md)
- [project-knowledge/decisions/CHANGELOG.md](../../../project-knowledge/decisions/CHANGELOG.md)
