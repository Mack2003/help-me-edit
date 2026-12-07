# AI Agent Skills Index & Discovery Guide

> **Rule:** Never load every skill blindly for minor tasks. Read [../../AGENTS.md](../../AGENTS.md) and [../../project-knowledge/CENTRAL_MEMORY.md](../../project-knowledge/CENTRAL_MEMORY.md), then load **only** the skills required for the active task domain.

---

## 1. Available Skills

| ID | Skill | Path | Primary Domain |
|---|---|---|---|
| 01 | **Next.js Frontend Engineering** | [nextjs-frontend/SKILL.md](nextjs-frontend/SKILL.md) | App Router, RSC boundaries, routing, metadata/SEO, Suspense, error boundaries, accessibility, responsive React UI |
| 02 | **Software Architecture** | [software-architecture/SKILL.md](software-architecture/SKILL.md) | Feature-based modules, dependency direction, engine abstractions, worker contracts, error modeling, extensibility |
| 03 | **Premium UI/UX Engineering** | [ui-ux-engineering/SKILL.md](ui-ux-engineering/SKILL.md) | Design system, typography, spacing, color tokens, upload/queue/settings UX, micro-interactions, visual hierarchy |
| 04 | **Media Processing Engineering** | [media-processing/SKILL.md](media-processing/SKILL.md) | Image/video/audio codecs, background removal, segmentation, compression, resizing, batch engines, ZIP generation |
| 05 | **Security and Data Safety** | [security-data-safety/SKILL.md](security-data-safety/SKILL.md) | Magic-byte/MIME validation, malformed media protection, memory/URL cleanup, ZIP safety, dependency licenses, zero-upload privacy |
| 06 | **Performance and Device Optimization** | [performance-optimization/SKILL.md](performance-optimization/SKILL.md) | Web Workers, WebGPU/WASM, bounded queues, transferables, lazy model loading, device capability detection, main-thread responsiveness |
| 07 | **Testing and Quality Assurance** | [testing-quality/SKILL.md](testing-quality/SKILL.md) | Unit/integration/browser/component tests, corrupted/large/unsupported media cases, cancellation, cleanup, download integrity |
| 08 | **Development Workflow & Project Memory** | [development-workflow/SKILL.md](development-workflow/SKILL.md) | Task planning, phased delivery, ADR recording, targeted memory updates, status & changelog maintenance |

---

## 2. Activation Matrix (Cross-Functional Combinations)

Use this matrix to select the right skill combination without over-loading context:

| Task Type | Required Skills |
|---|---|
| **New Image / Video / Audio Processing Feature** | `01` Next.js Frontend + `02` Software Architecture + `04` Media Processing + `05` Security & Data Safety + `06` Performance + `07` Testing & QA + `08` Development Workflow *(add `03` UI/UX if introducing new UI flows)* |
| **Landing Page / Tool Marketing / Navigation Shell** | `01` Next.js Frontend + `03` Premium UI/UX + `06` Performance + `07` Testing & QA |
| **Upload, Queue Cards, Settings Panel, Download UI** | `01` Next.js Frontend + `03` Premium UI/UX + `05` Security & Data Safety + `07` Testing & QA |
| **Worker Architecture / Queue Scheduler Changes** | `02` Software Architecture + `04` Media Processing + `05` Security & Data Safety + `06` Performance + `07` Testing & QA + `08` Development Workflow |
| **Adding or Swapping a Codec / AI Model Dependency** | `02` Software Architecture + `04` Media Processing + `05` Security & Data Safety + `06` Performance + `08` Development Workflow |
| **Design System / Token / Theme Updates** | `03` Premium UI/UX + `01` Next.js Frontend + `07` Testing & QA |
| **Bug Fix in Existing UI Component** | `01` Next.js Frontend + `07` Testing & QA *(+ `03` UI/UX if layout/interaction changes)* |
| **Bug Fix in Worker / Media Pipeline** | `04` Media Processing + `05` Security & Data Safety + `06` Performance + `07` Testing & QA |
| **Documentation / ADR / Roadmap Maintenance** | `08` Development Workflow |

---

## 3. Skill Format Standard

Every `SKILL.md` in `.agents/skills/` follows a consistent 11-part specification:
1. Purpose
2. Activation conditions
3. Responsibilities
4. Engineering principles
5. Implementation standards
6. Architecture requirements
7. Things to avoid
8. Required references
9. Expected deliverables
10. Validation checklist
11. Related project memories
