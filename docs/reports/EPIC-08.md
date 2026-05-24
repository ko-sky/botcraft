# EPIC-08 — Module-Aware Local AI Controller

> **Status:** DONE  
> **Streams:** A (boundary) · B (service skeleton) · C (experience/reward) · D (policy baseline) · E (API integration) · F (web UI) · G (DevOps) · H (regression/safety) · I (final QA & docs)

## Goal

Add an **optional** local AI controller as a patch strategy alongside the EPIC-07 heuristic. Default training remains **heuristic**. The controller proposes bounded instruction patches; the backend applies, validates via DSL, simulates, scores, and selects the best known instruction by physical result — not by AI self-report.

**Principle:** AI proposes → backend validates → simulation proves.

---

## Streams completed

| Stream | Focus                                                                         | Status |
| ------ | ----------------------------------------------------------------------------- | ------ |
| **A**  | Local AI controller boundary — Zod contracts, validation, context builder     | DONE   |
| **B**  | Controller service skeleton — FastAPI, health, metadata, suggest, train stubs | DONE   |
| **C**  | Experience & reward layer — `packages/training/src/experience/`               | DONE   |
| **D**  | Module-aware policy baseline — PyTorch CPU policy, motor duration head        | DONE   |
| **E**  | API integration — `trainingStrategy: local_ai`, fallback, train/update        | DONE   |
| **F**  | Web AI strategy UI — selector, fallback toggle, evidence panel                | DONE   |
| **G**  | DevOps — optional `ai-lab` Docker profile, controller Dockerfile, smoke       | DONE   |
| **H**  | Regression & safety — EPIC-07 anchors, boundary tests, docker smoke guards    | DONE   |
| **I**  | Final QA, docs & completion report (this file)                                | DONE   |

---

## Delivered artifacts

### Controller boundary (Stream A)

| Path                                                        | Purpose                                                          |
| ----------------------------------------------------------- | ---------------------------------------------------------------- |
| `packages/training/src/localAi/boundary/`                   | Context, proposal schemas, `validateLocalAiControllerProposal()` |
| `packages/training/src/localAi/constants.ts`                | Strategy id, policy head ids, forbidden proposal keys            |
| `docs/architecture-local-ai-controller-boundary-epic-08.md` | Architecture doc                                                 |

### Controller service (Streams B, D)

| Path                                                 | Purpose                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------- |
| `services/controller/`                               | Python 3.11 + FastAPI + PyTorch (CPU)                            |
| `services/controller/src/modubot_controller/policy/` | `ModuleInstructionPolicy`, motor duration head, checkpoint store |
| `services/controller/Dockerfile`                     | Optional container image (Stream G)                              |
| `services/controller/README.md`                      | Local + Docker run instructions                                  |

Endpoints: `GET /health`, `GET /metadata`, `POST /suggest`, `POST /train`.

### Experience / reward (Stream C)

| Path                                | Purpose                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `packages/training/src/experience/` | `computeInstructionUpdateReward()`, `buildInstructionUpdateExperience()`, session view |

Reward is physical-outcome based — distinct from best-run selection score.

### API integration (Stream E)

| Path                                                                       | Purpose                                                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `apps/api/src/handlers/trainingRun.ts`                                     | Strategy resolution, controller client, post-loop `/train`                    |
| `apps/api/src/services/localAiController.ts`                               | HTTP client with timeout                                                      |
| `apps/api/src/config/env.ts`                                               | `LOCAL_AI_CONTROLLER_URL`, `LOCAL_AI_CONTROLLER_TIMEOUT_MS`                   |
| `apps/api/src/contracts/trainingApi.ts`                                    | Request: `trainingStrategy`, `fallbackToHeuristic`; response: `localAi` union |
| `packages/training/src/localAi/strategy/localAiControllerPatchStrategy.ts` | Async patch strategy                                                          |
| `packages/training/src/localAi/applyInstructionPatchChanges.ts`            | Backend-owned patch apply                                                     |

### Web UI (Stream F)

| Path                                               | Purpose                                           |
| -------------------------------------------------- | ------------------------------------------------- |
| `apps/web/src/components/MissionRuntimeLab.tsx`    | Strategy selector, fallback checkbox              |
| `apps/web/src/components/TrainingResultsPanel.tsx` | Local AI evidence, patch source, best instruction |
| `apps/web/src/lib/local-ai-formatters.ts`          | Strategy / train status labels                    |

Web calls **`apps/api` only** — never `services/controller` directly.

### DevOps (Stream G)

| Path                             | Purpose                                                |
| -------------------------------- | ------------------------------------------------------ |
| `infra/docker-compose.local.yml` | `controller` service under `--profile ai-lab`          |
| `infra/docker-smoke.sh`          | Baseline heuristic checks + local_ai unavailable guard |
| `infra/docker-smoke-ai-lab.sh`   | Controller health + local_ai training via API          |
| `infra/env/.env.example`         | Controller URL / policy state env vars                 |

### Regression & safety (Stream H)

| Path                                                             | Purpose                                          |
| ---------------------------------------------------------------- | ------------------------------------------------ |
| `apps/api/src/regression/epic07Anchor.test.ts`                   | Frozen EPIC-07 numeric anchors                   |
| `apps/api/src/regression/epic08Safety.test.ts`                   | Default heuristic, invalid AI, timeout, fallback |
| `apps/api/src/regression/webExecutionBoundary.test.ts`           | Web must not import execution packages           |
| `packages/training/src/localAi/safety/localAiLoopSafety.test.ts` | Rejected AI → single simulation run              |

---

## How `local_ai` works

1. Client sends `POST /training/run` with `trainingStrategy: "local_ai"` (opt-in).
2. API health-checks controller (`GET /health`). If unavailable:
   - `503 LOCAL_AI_UNAVAILABLE` when `fallbackToHeuristic: false`
   - Heuristic loop when `fallbackToHeuristic: true`
3. Training loop uses `createLocalAiControllerPatchStrategy`:
   - Build `LocalAiControllerContext` from session state
   - `POST /suggest` → untrusted proposal
   - `validateLocalAiControllerProposal()` — reject forbidden fields, unknown modules, value mismatches
   - Apply bounded changes → **DSL validate** → simulate → score
4. Best run selected by simulation results (same as heuristic).
5. After session: experiences → `POST /train` (policy weight update, optional).

**Heuristic baseline:** omit `trainingStrategy` or set `"heuristic"` — identical EPIC-07 behavior.

---

## Safety guarantees

| Guarantee                    | Enforcement                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------- |
| Heuristic default            | `trainingStrategy` schema default `"heuristic"`; tests in `epic08Safety.test.ts` |
| AI output untrusted          | `validateLocalAiControllerProposal()` before apply                               |
| No executable script from AI | Forbidden keys: `script`, `commands`, …                                          |
| DSL gate                     | `validateModuleScript()` after every patch (heuristic + local_ai)                |
| Invalid patch → no re-sim    | Loop stops at `patch_rejected` with 1 run                                        |
| Web → API only               | ESLint `no-restricted-imports` + `webExecutionBoundary.test.ts`                  |
| Controller optional          | API starts without controller; Docker default = web + api                        |
| EPIC-07 anchors              | `epic07Anchor.test.ts` + cross-check in `epic08Safety.test.ts`                   |

---

## Docker modes

### Default (baseline MVP)

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
pnpm docker:smoke
```

Services: **api**, **web** only. Heuristic `/training/run` works. `local_ai` returns `503` when controller is not running.

### AI-lab profile (optional controller)

```bash
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d controller
pnpm docker:smoke:ai-lab
```

Services: **api**, **web**, **controller** (+ n8n/postgres/ollama if full profile). API uses `LOCAL_AI_CONTROLLER_URL=http://controller:8081`. Policy checkpoints persist in volume `controller_policy_data`.

### Local dev (no Docker)

```bash
# Terminal 1 — controller (optional)
cd services/controller && python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]" && python -m modubot_controller.main

# Terminal 2 — monorepo
pnpm dev
# Web: http://localhost:3000 — select Heuristic or Local AI in training panel
```

---

## Validation commands (Stream I — actual results)

```bash
pnpm install --frozen-lockfile   # OK
pnpm build                       # OK — 8 packages + Next.js
pnpm test                        # OK — @modubot/training: 66; @modubot/api: 67
pnpm lint                        # OK — 8 packages
pnpm typecheck                   # OK — 14 tasks
pnpm format:check                # OK
pnpm docker:smoke                # OK — 13 checks (+ SKIP local_ai unavailable if controller running)
pnpm docker:smoke:ai-lab         # OK — 5 checks (controller + local_ai via API)
```

### Docker Compose verification

```bash
docker compose -f infra/docker-compose.local.yml config --services
# Default: api, web

docker compose -f infra/docker-compose.local.yml --profile ai-lab config --services
# ai-lab adds: controller, n8n, n8n-postgres, ollama
```

**Result (Stream I):** `modubot-ai-local-api-1` **healthy** `:4000`, `modubot-ai-local-web-1` **running** `:3000`, `modubot-ai-local-controller-1` **healthy** `:8081` (when ai-lab profile enabled).

### Manual verification checklist

| Scenario                                      | Expected                                                                      |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| Web → Heuristic training                      | 2 runs, `patchSource: heuristic_optimizer`, `localAi.reason: not_implemented` |
| Web → Local AI + controller up                | `patchSource: ai_controller`, evidence panel populated                        |
| Web → Local AI + controller down, no fallback | Error `LOCAL_AI_UNAVAILABLE`                                                  |
| Web → Local AI + fallback enabled             | Heuristic run + `usedFallback: true` badge                                    |
| Unsupported mission                           | Parse error unchanged                                                         |

---

## Explicitly not implemented

- Ollama / LLM engineering critic (post-MVP)
- n8n workflow integration for training path
- PPO / Gymnasium / full RL framework
- GPU-only training or GPU in Docker
- Speed patching head (architecture allows; not active in MVP)
- Closed-loop runtime observations (contract hooks only)
- Real sensors, cameras, manipulators, robot constructor
- Database persistence for runs / policy (checkpoints in gitignored `.local/` or Docker volume only)
- OpenAPI generation for controller
- Controller in CI (TypeScript gates only; Python tests local)

---

## EPIC-07 behavior preserved

Frozen anchor (unchanged):

| Metric                     | Anchor                    |
| -------------------------- | ------------------------- |
| Default `trainingStrategy` | `heuristic`               |
| Runs (drive 10 m)          | **2**                     |
| Initial actual             | ≈ **2.832 m**             |
| Patched `durationMs`       | **49 427**                |
| Best actual                | ≈ **9.999 m**             |
| `stopReason`               | **`success`**             |
| `patchSource` (default)    | **`heuristic_optimizer`** |

---

## Definition of Done — EPIC-08

- [x] Local AI controller boundary defined
- [x] Controller service exists (`services/controller/`)
- [x] Controller suggests bounded instruction patches
- [x] Controller accepts training/update input
- [x] Policy baseline is local and optional
- [x] API supports `local_ai` strategy
- [x] Heuristic remains default
- [x] AI proposals validated before simulation
- [x] Web can choose heuristic / local_ai
- [x] Web shows strategy, patch source, evidence
- [x] Default Docker = web + api
- [x] AI runtime in optional `ai-lab` profile
- [x] EPIC-07 anchors green
- [x] Docs updated
- [x] Completion report created

---

## Handoff — EPIC-10 2D World & Target Mission Model

**EPIC-09 (DONE)** delivered verifiable self-learning: policy checkpoint lifecycle, API/UI learning evidence, multi-session evaluation. **Next epic:** 2D target-point missions.

| EPIC-10 should                                                  | Must not                                         |
| --------------------------------------------------------------- | ------------------------------------------------ |
| Add `World2D`, `Pose2D`, `TargetPoint`, `reach_point_2d` intent | Break EPIC-07 `drive_distance` regression        |
| Emit trajectory points + `finalPose` / `distanceToTarget`       | Require Ollama or n8n                            |
| Extend simulation for 2D kinematics                             | Replace heuristic default or ModuleScript format |

EPIC-08/09 deliverables EPIC-10 can rely on:

- Verifiable self-learning loop with checkpoint reuse ([EPIC-09.md](./EPIC-09.md))
- `POST /training/run` with strategy metadata, patch reasons, learning evidence
- Instruction patch pipeline: heuristic default, `local_ai` opt-in
- EPIC-07/08/09 safety regression suite

**Roadmap note:** Ollama / n8n **Engineering Critic** is **post-MVP** — not on the critical path to the visual 2D map learning demo.

Suggested starting points:

- Domain schemas for 2D world and target missions
- Simulation extensions for 2D pose and trajectory output
- Keep rule-based parser default; no LLM dependency
- Preserve EPIC-08 controller boundary and EPIC-09 learning evidence

---

## Related documents

- [architecture-local-ai-controller-boundary-epic-08.md](../architecture-local-ai-controller-boundary-epic-08.md)
- [ai-architecture.md](../ai-architecture.md) — Level A/B/C
- [devops-architecture.md](../devops-architecture.md) — Docker profiles
- [reports/EPIC-07.5.md](./EPIC-07.5.md) — migration prep handoff
- [services/controller/README.md](../../services/controller/README.md)
