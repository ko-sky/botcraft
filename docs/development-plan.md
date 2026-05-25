# ModuBot AI — Development Plan

> **EPIC-00.7** · Target DX and roadmap · Last updated: 2026-05-24

## MVP alignment summary

**Nearest MVP:** ModuBot AI MVP is a simple modular robot in a 2D world that learns to reach a user-selected target point. The system runs multiple training attempts, updates validated per-module instructions, visualizes trajectories on a 2D map, and exposes why each instruction patch was applied.

**Done (EPIC-00–08):** monorepo, domain, sim, DSL, compiler, API, heuristic training loop (Level A), module-aware migration, optional local AI controller (Level B).

**MVP path (EPIC-09–14):** self-learning controller loop → 2D mission lab (Run/Train) → 2D map UI → attempt history & instruction runtime → observation hooks → demo polish.

**Product UX (EPIC-10 — DONE):** user-facing **Run** (inference, latest checkpoint, no learning) and **Train** (live multi-attempt session + batched policy updates); AI-only in UI. 2D training now phase-locks a good turn and calibrates only `drive_forward` when heading is acceptable. Heuristic/phase recovery remains **internal safety** on the backend; legacy `trainingStrategy` API kept for regression.

**Post-MVP:** Ollama / n8n engineering critic — not required for the visual learning MVP.

Heuristic remains available **internally** for safety/recovery; product UI moves to AI-only **Run / Train** in EPIC-10. Web → API only. AI output = bounded instruction patches, never raw executable scripts.

## Status

**EPIC-00 is documentation and baseline only.** No application code, monorepo, or runnable services exist yet. **Implementation begins in EPIC-01.**

## Target Developer Experience

The following commands define the intended local workflow. They will be wired up in EPIC-01 and subsequent epics.

```bash
pnpm install      # Install all workspace dependencies
pnpm dev          # Start web + api in development mode (Docker Compose optional)
pnpm build        # Production build for all packages and apps
pnpm test         # Run unit and integration tests
pnpm lint         # ESLint across monorepo
pnpm typecheck    # TypeScript strict check, no emit
```

### Docker Compose (local AI lab)

```bash
# Baseline MVP — web + api only (heuristic training works)
docker compose -f infra/docker-compose.local.yml up --build -d
pnpm docker:smoke

# Optional local AI controller (EPIC-08)
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d controller
pnpm docker:smoke:ai-lab

# Full ai-lab profile (controller + n8n + Postgres + Ollama — post-MVP)
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d
docker exec modubot-ollama ollama pull qwen3-coder-next
```

See [devops-architecture.md](./devops-architecture.md) and [infra/docker-compose.local.yml](../infra/docker-compose.local.yml).

### Environment Setup

1. Copy `infra/env/.env.example` to `infra/env/.env.local` (gitignored).
2. Never commit real secrets, API keys, or production credentials.
3. Use `LLM_PROVIDER=mock` for development without GPU.

## Future Project Structure

```
modubot-ai/
├── apps/
│   ├── web/                 # Next.js — ModuBot Training Lab UI
│   └── api/                 # Fastify — validation, sim, training API
├── services/
│   └── controller/          # Python/PyTorch — trainable policy (EPIC-08)
├── packages/
│   ├── domain/              # Zod schemas, shared types
│   ├── dsl/                 # Module command DSL, static validator
│   ├── sim/                 # Deterministic 2D simulation core
│   ├── training/            # Scoring, optimizer, patch apply, version history
│   └── shared/              # Utilities, constants, test helpers
│   # instruction runtime: EPIC-07 partial in training; formal layer EPIC-12
├── docs/                    # Architecture and product docs (EPIC-00)
├── examples/                # Reference JSON fixtures
├── infra/
│   ├── docker-compose.local.yml
│   ├── env/
│   └── n8n/workflows/
└── package.json             # pnpm workspace root
```

### Package Responsibilities

| Package    | Responsibility                                       |
| ---------- | ---------------------------------------------------- |
| `domain`   | Single source of truth for entity schemas            |
| `dsl`      | Compile intent → script; validate scripts            |
| `sim`      | Run scripts; emit telemetry                          |
| `training` | Score runs; instruction patches; run/version history |
| `shared`   | Cross-cutting helpers                                |
| `apps/web` | Training Lab UI                                      |
| `apps/api` | HTTP API; orchestrates packages; calls n8n           |

## Technology Choices _(planned, not installed in EPIC-00)_

| Layer         | Choice                                         | Epic                  |
| ------------- | ---------------------------------------------- | --------------------- |
| Monorepo      | pnpm workspaces + Turborepo                    | EPIC-01               |
| Frontend      | Next.js, React                                 | EPIC-11               |
| Backend       | Fastify, TypeScript                            | EPIC-06               |
| Validation    | Zod                                            | EPIC-02               |
| Simulation    | Custom 2D integrator _(Rapier optional later)_ | EPIC-03               |
| Rendering     | Canvas or PixiJS                               | EPIC-11               |
| LLM local     | Ollama (`qwen3-coder-next` / `qwen3`)          | post-MVP              |
| RL controller | PyTorch, Stable-Baselines3 / TorchRL           | EPIC-08–09            |
| Workflows     | n8n                                            | post-MVP _(optional)_ |
| CI            | GitHub Actions                                 | EPIC-01               |

## Epic Roadmap

### EPIC-01 — Monorepo, Dev Environment, CI

- pnpm workspace scaffold
- TypeScript, ESLint, Prettier baseline
- `pnpm dev` / `build` / `test` / `lint` / `typecheck`
- GitHub Actions CI
- Add `apps/web/Dockerfile` and `apps/api/Dockerfile` (minimal but runnable images)
- Uncomment `web` and `api` in `infra/docker-compose.local.yml` — Docker is not a future placeholder after EPIC-01

### EPIC-02 — Domain Model & Schemas

**Status:** DONE — see [reports/EPIC-02.md](./reports/EPIC-02.md)

- Zod schemas and typed fixtures in `@modubot/domain`
- API diagnostic route `GET /domain/mvp`; web domain baseline screen
- Example JSON compatibility tests; Docker/CI wiring for domain dependency
- **Did not implement:** AI parser, simulation runner, training loop, optimizer — contracts only; AI deferred to EPIC-07+

### EPIC-03 — Physics Simulation Core

**Status:** DONE — see [reports/epic-03-simulation-core.md](./reports/epic-03-simulation-core.md)

- Deterministic fixed-step 2D integrator in `@modubot/sim`
- `ROTATE` command execution via interim `MvpMotorScriptInput`
- `TelemetryPoint[]` + `SimulationResult` emission; golden tests for reference script
- API diagnostic `GET /simulation/smoke`; web readiness panel (no execution UI)
- Reference script outcome: **failed** (undershoot ~2.83 m / 10 m target)

### EPIC-04 — Module Command DSL

**Status:** DONE — see [reports/epic-04-module-command-dsl.md](./reports/epic-04-module-command-dsl.md)

- Formal `@modubot/dsl` package — `ModuleScript`, `MotorRotateCommand`, parse, validate, pretty-print
- Legacy EPIC-00 script normalization; static validator with structured error codes
- `@modubot/sim` and API smoke consume validated `ModuleScript`; web DSL readiness panel (no execution UI)

### EPIC-05 — Mission Parser & Compiler

**Status:** DONE — see [reports/epic-05-parser-compiler.md](./reports/epic-05-parser-compiler.md)

- `@modubot/compiler` — rule-based parser (EN/RU), drive-distance compiler, `parseAndCompileMission`
- Sim integration proof; API `GET /compiler/smoke`; web parser/compiler readiness panel
- Compiled baseline undershoots (~2.83 m / 10 m) — fixed by EPIC-07 training loop

### EPIC-06 — Simulation Runner API & Runtime Web UI

**Status:** DONE — see [reports/EPIC-06.md](./reports/EPIC-06.md)

- Product routes: `POST /mission/parse`, `/script/compile`, `/simulation/run`, `/mission/run`
- Typed web client + `MissionRuntimeLab` runtime UI (API-only execution boundary)
- Docker vertical slice: web + api; diagnostic smokes preserved; ai-lab optional
- `"drive 10 meters"` → single `/mission/run` still **failed** undershoot (~2.83 m); use `/training/run` for success

### EPIC-07 — Training Loop / Script Optimizer _(Level A)_

**Status:** DONE — see [reports/EPIC-07.md](./reports/EPIC-07.md)

- `@modubot/training`: contracts, scoring, duration patch engine, `runTrainingLoop()`
- Product route: `POST /training/run` — parse → compile → multi-run simulate/patch → best script
- Web Training UI: run history, best run marker, script diff (API-only execution)
- Docker smoke: `pnpm docker:smoke`; ESLint web import boundaries; ai-lab optional
- `"drive 10 meters"` → training often reaches **success in 2 runs** (baseline ~2.83 m → ~10 m)

### EPIC-07.5 — Module-Aware Migration Prep

**Status:** DONE — see [reports/EPIC-07.5.md](./reports/EPIC-07.5.md)

Migration epic between EPIC-07 and EPIC-08. **Did not rewrite EPIC-07.** Added compatibility layer and instruction-oriented terminology for module-aware patching and AI-ready controller boundary.

| Stream | Focus                                                                                                                  |
| ------ | ---------------------------------------------------------------------------------------------------------------------- |
| A      | Architecture migration notes — [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) (**DONE**) |
| B      | Instruction terminology & compatibility — `packages/training/src/instruction/` (**DONE**)                              |
| C      | Module capability audit — [module-capability-audit-epic-07.5.md](./module-capability-audit-epic-07.5.md) (**DONE**)    |
| D      | Training patch abstraction — `InstructionPatchStrategy` (**DONE**)                                                     |
| E      | API response compatibility — additive `/training/run` fields (**DONE**)                                                |
| F      | Web copy / UX migration — instruction-oriented labels (**DONE**)                                                       |
| G      | DevOps / regression safety — `epic07Anchor` tests + docker smoke (**DONE**)                                            |
| H      | Final QA & completion report (**DONE**)                                                                                |

**Regression contract preserved:** `POST /mission/run`, `POST /training/run`, duration-only heuristic, 2 runs, `durationMs` 14 000 → 49 427, best actual ≈ 9.999 m.

### EPIC-08 — Local AI Controller _(Level B)_

**Status:** DONE — [reports/EPIC-08.md](./reports/EPIC-08.md)

Delivered optional `local_ai` patch strategy alongside EPIC-07 heuristic: controller boundary, PyTorch policy, API integration, web strategy UI. Heuristic default; `local_ai` opt-in. Full self-learning loop output (trajectories, unified attempt records) continues in **EPIC-09**.

| Stream | Focus                                                                                                                                                    |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A      | Local AI controller boundary — [architecture-local-ai-controller-boundary-epic-08.md](./architecture-local-ai-controller-boundary-epic-08.md) (**DONE**) |
| B      | Controller service skeleton — [services/controller/README.md](../services/controller/README.md) (**DONE**)                                               |
| C      | Experience & reward preparation — `packages/training/src/experience/` (**DONE**)                                                                         |
| D      | Module-aware policy baseline — PyTorch CPU policy in `services/controller/` (**DONE**)                                                                   |
| E      | API integration: `local_ai` strategy (**DONE**)                                                                                                          |
| F      | Web AI strategy UI (**DONE**)                                                                                                                            |
| G      | DevOps / optional AI runtime — Docker `ai-lab` profile + controller (**DONE**)                                                                           |
| H      | Regression & safety hardening (**DONE**)                                                                                                                 |
| I      | Final QA, docs & completion report (**DONE**)                                                                                                            |

- Python/PyTorch service (`services/controller/`) — **optional** patch strategy alongside EPIC-07 heuristic
- Default: `trainingStrategy: heuristic`. Opt-in: `local_ai` via API + Web
- Controller proposes bounded patches; API applies → DSL validates → sim proves
- Docker: default **web + api**; controller in `--profile ai-lab`
- CI: TypeScript gates only — controller not required

### EPIC-09 — Self-Learning Controller Loop

**Status:** DONE — [reports/EPIC-09.md](./reports/EPIC-09.md) · [self-learning-controller-loop-epic-09.md](./self-learning-controller-loop-epic-09.md)

| Stream | Focus                                                             |
| ------ | ----------------------------------------------------------------- |
| A      | Self-learning acceptance contract — schemas, criteria             |
| B      | Controller policy lifecycle — metadata, checkpoint ids            |
| C      | Real train update — reward-weighted supervised step               |
| D      | API learning evidence — `localAi.learning`, `localAi.controller`  |
| E      | Multi-session evaluation — checkpoint reuse proof                 |
| F      | Experience log — JSONL + `/learning/status`                       |
| G      | Web Self-Learning Evidence panel                                  |
| H      | Regression & safety — EPIC-07/08 anchors + learning failure modes |
| I      | Final QA, docs & completion report (**DONE**)                     |

- Verifiable self-learning: experience → train → checkpoint → next session uses updated policy
- API/UI expose learning evidence (policyVersion, checkpoint, train update, reward)
- Heuristic default; `local_ai` opt-in; EPIC-07 regression preserved
- **Ollama Engineering Critic is not required for MVP self-learning demo** — post-MVP

### EPIC-09.2 — Long Distance Mission Segmentation

**Status:** DONE — [reports/EPIC-09.2.md](./reports/EPIC-09.2.md)

- Split long straight-drive missions into sequential motor segments (max **120 000 ms** per command)
- Compiler, DSL, simulation, training patching, API acceptance, UI segmentation panel
- `drive 10 meters` anchor preserved; `drive 100 meters` compiles, simulates, and trains to target

### EPIC-10 — 2D Mission Lab: Run vs Train

**Status:** **DONE** — [reports/EPIC-10.md](./reports/EPIC-10.md) · [2d-mission-lab-epic-10.md](./2d-mission-lab-epic-10.md)

| Stream | Focus                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------ |
| A–I    | Semantics → API → controller → domain → web map → explorer → AI-only UI → DevOps → QA — **DONE**             |
| 10.3   | Live AI training sessions: start/status/stop API, polling UX, progress charts, bounded map layers — **DONE** |

- **Run** = latest policy checkpoint, one attempt, **no weight update**
- **Train** = live multi-attempt session + experiences + batched `/train` updates + checkpoint bump evidence
- Heuristic / bracket recovery **internal only**; UI shows Run / Train + policy status
- Legacy `POST /mission/run` and `/training/run` retained for EPIC-07/09 regression

### EPIC-11 — Goal Sensor / Camera Observation

- Use 2D target/path data from EPIC-10 to produce **observation evidence**
- Target visible within sensor radius; first-seen time; closest observed distance
- Sensor confidence; observation-driven AI learning signal
- Schema + sim/API hooks first — no real camera hardware
- Must not break Run/Train semantics or legacy regression anchors

### EPIC-12 — Attempt History & Instruction Runtime

- Formalize instruction versions, attempt history, `best_known`, patch provenance
- Validation status, simulation result, telemetry summary per attempt
- In-memory first; persistent DB optional / post-MVP
- Observations placeholder field (empty until EPIC-13)

### EPIC-13 — Observation Hooks

- Schema / API / UI extension point for future sensor observations
- No real sensors or cameras — attempt details show Observations as empty/future-ready unless provided

### EPIC-14 — MVP Demo Polish & GitHub Packaging

- README, demo GIF, example session export
- Architecture diagram, portfolio narrative
- Final MVP completion report

### Post-MVP — Ollama Engineering Critic / n8n

- n8n + Ollama integration for mission parsing assist and failure diagnosis
- Models: `qwen3-coder-next` (preferred) or `qwen3`
- `LLM_PROVIDER=ollama` / `n8n`; mock/rule-based path remains default
- **Not required** for the visual 2D map learning MVP

## Definition of Done — EPIC-00

- [x] MVP scope documented
- [x] Architecture pipeline documented
- [x] Domain model documented
- [x] Simulation assumptions documented
- [x] UI wireframe and states documented
- [x] DevOps / LLM / n8n baseline documented
- [x] Example robot, mission, script JSON
- [x] Docker Compose skeleton and env example
- [ ] **No app implementation** _(by design)_

## Completion Reports

Implementation summaries for finished epics:

- [reports/README.md](./reports/README.md) — index
- [reports/EPIC-00.md](./reports/EPIC-00.md) — Product & Architecture Baseline
- [reports/EPIC-01.md](./reports/EPIC-01.md) — Monorepo & Dev Environment (Streams A–C2)
- [reports/EPIC-02.md](./reports/EPIC-02.md) — Domain Model & Zod Schemas (Streams A–E)
- [reports/epic-03-simulation-core.md](./reports/epic-03-simulation-core.md) — Physics Simulation Core (Streams A–H)
- [reports/epic-04-module-command-dsl.md](./reports/epic-04-module-command-dsl.md) — Module Command DSL (Streams A–I)
- [reports/epic-05-parser-compiler.md](./reports/epic-05-parser-compiler.md) — Parser & Compiler (Streams A–I)
- [reports/EPIC-06.md](./reports/EPIC-06.md) — Simulation Runner API & Runtime Web UI (Streams A–G)
- [reports/EPIC-07.md](./reports/EPIC-07.md) — Training Loop / Script Optimizer (Streams A–G)
- [reports/EPIC-07.5.md](./reports/EPIC-07.5.md) — Module-Aware Migration Prep (Streams A–H)
- [reports/EPIC-08.md](./reports/EPIC-08.md) — Local AI Controller (Streams A–I)
- [reports/EPIC-09.md](./reports/EPIC-09.md) — Self-Learning Controller Loop (Streams A–I)
- [reports/EPIC-09.2.md](./reports/EPIC-09.2.md) — Long Distance Mission Segmentation
- [reports/EPIC-10.md](./reports/EPIC-10.md) — 2D Mission Lab Run vs Train + Live AI Training Session UX (Streams A–I + 10.3 — **DONE**)

## Related Documents

- [architecture-local-ai-controller-boundary-epic-08.md](./architecture-local-ai-controller-boundary-epic-08.md) — EPIC-08 Stream A boundary
- [mvp-scope.md](./mvp-scope.md)
- [architecture.md](./architecture.md)
- [devops-architecture.md](./devops-architecture.md)
- [local-llm-strategy.md](./local-llm-strategy.md)
- [n8n-integration.md](./n8n-integration.md)
