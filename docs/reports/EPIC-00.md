# EPIC-00 — Product & Architecture Baseline

> **Status:** DONE  
> **Deliverable type:** Documentation and examples only (no application code)

## Goal

Form the architectural foundation of ModuBot AI before implementation: MVP scope, pipeline, domain model, simulation assumptions, UI wireframe, DevOps/LLM strategy, and reference JSON fixtures.

## Tasks completed

### EPIC-00.1 — MVP Scope (`docs/mvp-scope.md`)

- Fixed first scenario: two-wheel car, command «Drive 10 meters»
- In scope / out of scope lists
- Architectural constraints (parser → intent only, backend as source of truth)

### EPIC-00.2 — Architecture Pipeline (`docs/architecture.md`)

- Full pipeline: Parser → Intent → Compiler → Script → Validator → Sim → Telemetry → Score → Optimizer
- Service boundaries and why AI is constrained to mission extraction

### EPIC-00.3 — Domain Model (`docs/domain-model.md`)

- Core entities with TypeScript-like types
- MVP vs future-facing labels

### EPIC-00.4 — Simulation Assumptions (`docs/simulation-assumptions.md`)

- 2D top-down model, success band 9.8–10.2 m, determinism requirement

### EPIC-00.5 / 00.6 — UI Wireframe & States (`docs/ui-wireframe.md`)

- ModuBot Training Lab layout
- 8 UI states (Idle → Error, including future training states)

### EPIC-00.7 — Development Plan (`docs/development-plan.md`)

- Target DX commands, monorepo layout, epic roadmap EPIC-01–EPIC-11

### EPIC-00.11–00.13 — DevOps & AI Baseline

| File                          | Content                                                  |
| ----------------------------- | -------------------------------------------------------- |
| `docs/devops-architecture.md` | Docker-first lab; n8n/Ollama optional for MVP            |
| `docs/local-llm-strategy.md`  | Allowed/forbidden LLM tasks, provider modes              |
| `docs/n8n-integration.md`     | Workflow orchestration boundaries, untrusted output rule |

### EPIC-00.8–00.10 — Example JSON

| File                                             | Purpose                        |
| ------------------------------------------------ | ------------------------------ |
| `examples/robots/simple-car-v1.json`             | Fixed two-wheel car            |
| `examples/missions/drive-10m.json`               | `drive_distance`, 10 m, ±0.2 m |
| `examples/scripts/drive-10m-initial-script.json` | Naive motor script             |

### EPIC-00.14–00.16 — Infra Skeleton

| File                             | Purpose                                          |
| -------------------------------- | ------------------------------------------------ |
| `infra/docker-compose.local.yml` | n8n, postgres, ollama (web/api added in EPIC-01) |
| `infra/env/.env.example`         | Env template, `LLM_PROVIDER=mock` default        |
| `infra/n8n/workflows/README.md`  | Planned workflow exports                         |

## Post-EPIC-00 amendments (before EPIC-01)

- Added **EPIC-11 — Optional AI Parser** to roadmap
- Documented: n8n/Ollama **not required** for MVP (`mock` mode)
- Added `ollama pull` comment in `.env.example`
- EPIC-01 planned to include Dockerfiles and uncomment web/api in compose

## Validation

- All 15 required files exist
- Example JSON valid
- Architecture consistency check passed across all docs

## Not in scope (by design)

- No monorepo, no apps, no packages, no runnable services

## Follow-up

EPIC-01 — monorepo setup and application skeletons.
