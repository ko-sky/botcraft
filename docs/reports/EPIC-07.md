# EPIC-07 — Training Loop / Script Optimizer

> **Status:** DONE  
> **Streams:** A (contracts & scoring) · B (patch engine) · C (loop core) · D (product API) · E (web training UI) · F (DevOps/Docker/CI) · G (final QA & docs)

## Goal

Deliver a deterministic **Level A** heuristic optimizer: parse → compile → simulate → patch motor `durationMs` → re-simulate → select best run. Expose the loop via `POST /training/run` and a browser training panel. No neural weights, no Ollama, no persistence.

---

## Streams completed

| Stream | Focus                                              | Status |
| ------ | -------------------------------------------------- | ------ |
| **A**  | `@modubot/training` contracts, scoring, best-run   | DONE   |
| **B**  | Duration-only script patch engine                  | DONE   |
| **C**  | `runTrainingLoop()` with DI and stop conditions    | DONE   |
| **D**  | `POST /training/run` product API                   | DONE   |
| **E**  | Web Training UI (`Run training`, history, diff)    | DONE   |
| **F**  | Docker smoke, ESLint web boundary, CI gates        | DONE   |
| **G**  | Final QA, completion report, doc index (this file) | DONE   |

Recommended execution order: A → B → C → D → (E ∥ F) → G.

---

## Delivered artifacts

### `@modubot/training` — contracts & scoring (Stream A)

| Path                                                 | Purpose                                              |
| ---------------------------------------------------- | ---------------------------------------------------- |
| `packages/training/src/schemas/config.ts`            | `TrainingConfig`, defaults (`maxRuns=5`, etc.)       |
| `packages/training/src/schemas/run.ts`               | `TrainingRun`, metrics, score, telemetry summary     |
| `packages/training/src/schemas/session.ts`           | In-memory session aggregate                          |
| `packages/training/src/schemas/score.ts`             | Tier-based score (success ≫ failed)                  |
| `packages/training/src/schemas/metrics.ts`           | Distance deviation, mission status derivation        |
| `packages/training/src/schemas/bestRunSelection.ts`  | Best-run selection record                            |
| `packages/training/src/scoring/computeScore.ts`      | Higher score = better physical outcome               |
| `packages/training/src/scoring/selectBestRun.ts`     | Success → min \|error\| → battery → duration → index |
| `packages/training/src/scoring/buildTrainingRun.ts`  | Simulation result → `TrainingRun`                    |
| `packages/training/src/fixtures/drive10mBaseline.ts` | Baseline undershoot fixture (~2.832 m)               |

### Patch engine (Stream B)

| Path                                                     | Purpose                                      |
| -------------------------------------------------------- | -------------------------------------------- |
| `packages/training/src/patching/patchModuleScript.ts`    | `patchModuleScriptFromMetrics()`             |
| `packages/training/src/patching/computeDurationScale.ts` | Proportional scale from undershoot/overshoot |
| `packages/training/src/patching/constants.ts`            | Scale clamp `[0.5, 4.0]`, strategy id        |

Baseline 2.832 m / 10 m → initial duration 14 000 ms → patched ~49 420 ms on run 2.

### Training loop (Stream C)

| Path                                                             | Purpose                                            |
| ---------------------------------------------------------------- | -------------------------------------------------- |
| `packages/training/src/loop/runTrainingLoop.ts`                  | simulate → score → patch → validate → repeat       |
| `packages/training/src/loop/types.ts`                            | DI: `runSimulation(script) => { result, reason? }` |
| `packages/training/src/loop/runTrainingLoop.test.ts`             | Unit tests (8)                                     |
| `packages/training/src/loop/runTrainingLoop.integration.test.ts` | With `@modubot/sim` (devDependency)                |

**Stop reasons:** `success`, `max_runs_reached`, `patch_rejected`, `no_improvement`, `simulation_error`.

**Defaults:** `maxRuns=5`, `stopOnSuccess=true`, `minImprovementMeters=0.01`.

### API — product training route (Stream D)

| Path                                             | Purpose                                  |
| ------------------------------------------------ | ---------------------------------------- |
| `apps/api/src/contracts/trainingApi.ts`          | Request/response Zod schemas, builders   |
| `apps/api/src/handlers/trainingRun.ts`           | Parse → compile → `runTrainingLoop`      |
| `apps/api/src/routes/trainingRun.ts`             | `POST /training/run`                     |
| `apps/api/src/routes/productTrainingRun.test.ts` | Route tests (6)                          |
| `apps/api/Dockerfile`                            | Build + runtime copy `@modubot/training` |

### Web — training UI (Stream E)

| Path                                               | Purpose                                       |
| -------------------------------------------------- | --------------------------------------------- |
| `apps/web/src/lib/training-api.ts`                 | Typed client for `POST /training/run`         |
| `apps/web/src/lib/script-diff.ts`                  | Pretty-print, initial→best diff, patch reason |
| `apps/web/src/components/TrainingResultsPanel.tsx` | Summary, run history, best script, diff       |
| `apps/web/src/components/MissionRuntimeLab.tsx`    | Run mission + Run training, viewport tabs     |
| `apps/web/src/app/globals.css`                     | Training grid areas, best-run row highlight   |
| `apps/web/src/app/page.tsx`                        | Platform readiness lists `/training/run`      |

Web calls **API only** — ESLint `no-restricted-imports` blocks `@modubot/training`, `sim`, `compiler`, `dsl`.

### DevOps (Stream F)

| Path                                     | Purpose                                                 |
| ---------------------------------------- | ------------------------------------------------------- |
| `infra/docker-smoke.sh`                  | GET smokes + `POST /mission/run` + `POST /training/run` |
| `package.json`                           | Script `pnpm docker:smoke`                              |
| `eslint.config.mjs`                      | Web execution boundary enforcement                      |
| `.cursor/rules/devops-stream-docker.mdc` | Compose rebuild guidance for DevOps streams             |
| `infra/docker-compose.local.yml`         | Unchanged baseline: **web + api**; `ai-lab` optional    |

Diagnostic routes retained: `GET /health`, `/domain/mvp`, `/simulation/smoke`, `/compiler/smoke`.

---

## Product route

| Method | Path            | Purpose                                                         |
| ------ | --------------- | --------------------------------------------------------------- |
| `POST` | `/training/run` | Parse → compile → training loop → session summary + best script |

**Request:**

```json
{ "missionText": "drive 10 meters", "maxRuns": 5 }
```

- `maxRuns`: optional, integer **2–10**, default **5**
- `robotId`: optional, only `simple_car_v1` supported

**Response highlights (`ok: true`, HTTP 200 — even when baseline run failed):**

| Field                                    | Typical value (`"drive 10 meters"`)   |
| ---------------------------------------- | ------------------------------------- |
| `data.initialActualDistanceMeters`       | **≈ 2.832**                           |
| `data.bestActualDistanceMeters`          | **≈ 9.999** (inside ±0.2 m band)      |
| `data.stopReason`                        | **`success`** (often after 2 runs)    |
| `data.runs.length`                       | **2** (baseline + one duration patch) |
| `data.bestRun.runIndex`                  | **1**                                 |
| `data.improvementSummary.reachedTarget`  | **`true`**                            |
| `data.bestScript.commands[0].durationMs` | **~49 420** (from 14 000 ms baseline) |

**Parse failure** (e.g. `"rotate 90 degrees"`): HTTP **422**, `MISSION_PARSE_FAILED`, phase `parse`.

**Invalid `maxRuns`:** HTTP **400**, `INVALID_REQUEST`.

---

## Dependency graph

```
web (@modubot/domain, @modubot/shared)
  └─ HTTP → api
              ├─ @modubot/training → @modubot/dsl, @modubot/domain
              ├─ @modubot/sim
              ├─ @modubot/compiler
              └─ @modubot/shared
```

- `@modubot/sim` in training package: **devDependency** only (integration test)
- CI: pnpm lint/test/build — **no Docker, Ollama, n8n, Postgres, PyTorch, API keys**

---

## Validation commands (actual results)

### Monorepo quality gates

```bash
pnpm install      # OK — lockfile up to date
pnpm build        # OK — 8 packages + Next.js standalone
pnpm test         # OK — @modubot/training: 34 tests; @modubot/api: 46 tests
pnpm lint         # OK — 8 packages (web import boundaries enforced)
pnpm typecheck    # OK — 14 tasks
pnpm format:check # OK
```

**Training test breakdown:**

| File                                       | Tests |
| ------------------------------------------ | ----- |
| `patching/patchModuleScript.test.ts`       | 11    |
| `scoring.test.ts`                          | 7     |
| `selectBestRun.test.ts`                    | 5     |
| `loop/runTrainingLoop.test.ts`             | 8     |
| `loop/runTrainingLoop.integration.test.ts` | 1     |
| `index.test.ts`                            | 2     |

**API test breakdown (training-related):**

| File                            | Tests |
| ------------------------------- | ----- |
| `productTrainingRun.test.ts`    | 6     |
| _(other product + smoke files)_ | 40    |

### Docker Compose

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
pnpm docker:smoke
```

**Result:** `modubot-ai-local-api-1` **healthy** `:4000`, `modubot-ai-local-web-1` **running** `:3000`. Only web + api (no ai-lab profile).

| Check                                    | Result                                               |
| ---------------------------------------- | ---------------------------------------------------- |
| `GET /health`                            | `status: ok`                                         |
| `GET /domain/mvp`                        | `simple_car_v1`                                      |
| `GET /simulation/smoke`                  | Baseline undershoot ~2.832 m                         |
| `GET /compiler/smoke`                    | HTTP 200                                             |
| `POST /mission/run` `"drive 10 meters"`  | `ok: true`, `missionStatus: failed`, actual ~2.832 m |
| `POST /training/run` `"drive 10 meters"` | `ok: true`, `stopReason: success`, run history ≥ 2   |

### Manual browser verification (http://localhost:3000)

| Scenario                             | Observed                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| **"drive 10 meters"** → Run training | Training Summary, Run History (★ best), Best Script, Script Diff (duration 14000 → ~49420) |
| **"drive 10 meters"** → Run mission  | Single Run panels unchanged; baseline undershoot ~2.832 m                                  |
| **"turn left"** → Run training       | Training Error: `MISSION_PARSE_FAILED`, `UNSUPPORTED_MISSION`                              |
| Distance Snapshot tabs               | Single run / Training best switch after both flows run                                     |

---

## Final QA & documentation (Stream G)

| File                                          | Update                                         |
| --------------------------------------------- | ---------------------------------------------- |
| [EPIC-07.md](./EPIC-07.md)                    | This report — streams A–G                      |
| [README.md](./README.md)                      | Index row + timeline                           |
| [development-plan.md](../development-plan.md) | EPIC-07 DONE + completion report link          |
| `apps/web/src/lib/*-readiness.ts`             | `nextEpic` → **EPIC-08** (Local AI Controller) |

---

## Explicitly not implemented

EPIC-07 did **not** implement:

- EPIC-08 PyTorch / PPO local AI controller
- EPIC-09 Ollama / n8n engineering critic
- PixiJS or canvas telemetry replay (EPIC-10)
- Run history persistence or database storage (EPIC-11)
- Speed patching (duration-only heuristic in MVP)
- Streaming live training progress over WebSocket/SSE
- AI explanation of patch decisions
- OpenAPI spec generation
- Physics constant tuning to improve baseline compile

---

## Decisions and constraints

| Decision                              | Rationale                                                           |
| ------------------------------------- | ------------------------------------------------------------------- |
| Duration-only patch (not speed)       | Simplest deterministic heuristic; speed left for EPIC-08+           |
| Training HTTP 200 when loop completes | Same honesty model as `/mission/run` — outcome in session fields    |
| Web → API only                        | Execution boundary; ESLint enforces no server packages in browser   |
| `@modubot/training` server-side only  | Optimizer logic stays in API/packages                               |
| Baseline compile unchanged            | EPIC-05 compiler output is run 0; training patches from sim metrics |
| `pnpm docker:smoke` local-only        | CI stays Docker-free per EPIC-01 contract                           |
| ai-lab services optional              | n8n/Ollama/Postgres under `profiles: ["ai-lab"]`                    |

Architectural constraints preserved:

- TypeScript strict mode
- CI does not require Docker, Ollama, n8n, Postgres, model downloads, or API keys
- `LLM_PROVIDER=mock` default in compose

---

## Follow-up — EPIC-08 Local AI Controller

### What EPIC-08 can rely on

| Delivered in EPIC-07              | Use in EPIC-08                                             |
| --------------------------------- | ---------------------------------------------------------- |
| `POST /training/run`              | Baseline heuristic loop to compare against learned patches |
| `TrainingRun` / scoring contracts | Reward signal and best-run selection patterns              |
| Patch → validate → sim loop       | Same gate: static DSL validator before simulation          |
| Web training panels               | Extend with AI-suggested patches (still API-mediated)      |
| Duration patch proven             | Add speed / multi-head policy outputs as new patch types   |

### EPIC-08 should implement

- Python/PyTorch controller service (`services/controller/`)
- Policy output as constrained `InstructionPatch` (not raw script)
- API orchestration layer — validator always gates patches
- Optional: dedicated route for AI-assisted training session

### Open notes for EPIC-08

- Keep heuristic `POST /training/run` as fallback (`LLM_PROVIDER=mock` path)
- Do not bypass `@modubot/dsl` validation for any patch source
- Multi-run history persistence deferred to EPIC-11

---

## Related documents

- [EPIC-06.md](./EPIC-06.md) — product API and runtime UI this epic extends
- [epic-05-parser-compiler.md](./epic-05-parser-compiler.md) — baseline compile (~2.832 m undershoot)
- [development-plan.md](../development-plan.md) — epic roadmap
- [devops-architecture.md](../devops-architecture.md) — Docker-first local lab
- [ai-architecture.md](../ai-architecture.md) — Level A (EPIC-07) vs B/C (EPIC-08/09)
