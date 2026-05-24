# EPIC-06 — Simulation Runner API & Runtime Web UI

> **Status:** DONE  
> **Streams:** A (contracts) · B (parse/compile routes) · C (simulation run) · D (mission run) · E (web runtime UI) · F (DevOps/tests/Docker) · G (final QA & docs)

## Goal

Deliver a production-quality vertical slice: **docker compose up → web → mission input → API product run → parse/compile/simulate → result in UI**. Deterministic execution only — no AI, training, or optimizer.

---

## Streams completed

| Stream | Focus                                                     | Status |
| ------ | --------------------------------------------------------- | ------ |
| **A**  | Product API contracts & error envelope                    | DONE   |
| **B**  | `POST /mission/parse`, `POST /script/compile`             | DONE   |
| **C**  | `POST /simulation/run`                                    | DONE   |
| **D**  | `POST /mission/run` (orchestrated pipeline)               | DONE   |
| **E**  | Web runtime mission UI (`MissionRuntimeLab`)              | DONE   |
| **F**  | Tests, Docker validation, initial completion report       | DONE   |
| **G**  | Final QA pass, doc audit, stale-copy fixes (this section) | DONE   |

Recommended execution order: A → (B ∥ C) → D → E → F → G.

---

## Delivered artifacts

### API — product contracts (Stream A)

| Path                                              | Purpose                                                         |
| ------------------------------------------------- | --------------------------------------------------------------- |
| `apps/api/src/contracts/productErrors.ts`         | `{ ok, requestId, data \| error }` envelope, phase-aware errors |
| `apps/api/src/contracts/productApi.ts`            | Zod request/response schemas, route registry, builders          |
| `apps/api/src/contracts/index.ts`                 | Public contract exports                                         |
| `apps/api/src/contracts/productContracts.test.ts` | Contract/schema tests (13 tests)                                |

### API — product routes (Streams B–D)

| Path                                               | Purpose                                         |
| -------------------------------------------------- | ----------------------------------------------- |
| `apps/api/src/lib/productHttp.ts`                  | Shared Fastify reply helpers for product errors |
| `apps/api/src/services/mvpRobot.ts`                | `resolveMvpRobot()` → `simple_car_v1`           |
| `apps/api/src/services/mvpSimulation.ts`           | `runMvpDriveDistanceSimulation()` wrapper       |
| `apps/api/src/handlers/missionParse.ts`            | Parse handler                                   |
| `apps/api/src/handlers/scriptCompile.ts`           | Compile handler                                 |
| `apps/api/src/handlers/simulationRun.ts`           | Simulation run handler                          |
| `apps/api/src/handlers/missionRun.ts`              | Consolidated pipeline handler                   |
| `apps/api/src/routes/mission.ts`                   | `POST /mission/parse`                           |
| `apps/api/src/routes/script.ts`                    | `POST /script/compile`                          |
| `apps/api/src/routes/simulationRun.ts`             | `POST /simulation/run`                          |
| `apps/api/src/routes/missionRun.ts`                | `POST /mission/run`                             |
| `apps/api/src/routes/productMissionScript.test.ts` | Parse + compile route tests (8 tests)           |
| `apps/api/src/routes/productSimulationRun.test.ts` | Simulation run tests (5 tests)                  |
| `apps/api/src/routes/productMissionRun.test.ts`    | Mission run tests (5 tests)                     |
| `apps/api/src/server.ts`                           | Registers diagnostic + product routes           |

Diagnostic routes unchanged: `GET /health`, `/domain/mvp`, `/simulation/smoke`, `/compiler/smoke`.

### Web — runtime UI (Stream E)

| Path                                            | Purpose                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------- |
| `apps/web/src/lib/product-api.ts`               | Typed client for `POST /mission/run` + error handling                 |
| `apps/web/src/lib/formatters.ts`                | Distance, pipeline, telemetry display helpers                         |
| `apps/web/src/components/MissionRuntimeLab.tsx` | Mission input, pipeline status, script, simulation, telemetry preview |
| `apps/web/src/app/page.tsx`                     | Runtime Lab as primary page; platform readiness in `<details>`        |
| `apps/web/src/app/globals.css`                  | Runtime Lab layout styles                                             |

Web calls **API only** — no `@modubot/compiler`, `@modubot/dsl`, or `@modubot/sim` in the browser bundle.

### DevOps (Stream F)

| Path                             | Notes                                                                  |
| -------------------------------- | ---------------------------------------------------------------------- |
| `infra/docker-compose.local.yml` | Baseline: **web + api** only; `ai-lab` profile for n8n/Ollama/Postgres |
| `apps/api/Dockerfile`            | Builds compiler/sim/domain chain; product routes included              |
| `apps/web/Dockerfile`            | Next.js standalone; `NEXT_PUBLIC_API_URL=http://localhost:4000`        |

---

## Product routes implemented

| Method | Path              | Purpose                                              |
| ------ | ----------------- | ---------------------------------------------------- |
| `POST` | `/mission/parse`  | Parse mission text → `MissionIntent`                 |
| `POST` | `/script/compile` | Compile intent → validated `ModuleScript`            |
| `POST` | `/simulation/run` | Run simulation for intent + script                   |
| `POST` | `/mission/run`    | Full pipeline: parse → compile → validate → simulate |

All product routes use request field **`missionText`** (not `text`) where applicable.

---

## Request / response summary

### Success envelope

```json
{ "ok": true, "requestId": "req-N", "data": { ... } }
```

### Error envelope

```json
{
  "ok": false,
  "requestId": "req-N",
  "error": {
    "code": "MISSION_PARSE_FAILED",
    "phase": "parse",
    "message": "Mission parsing failed.",
    "issues": [{ "code": "UNSUPPORTED_MISSION", "message": "...", "field": "sourceText" }]
  }
}
```

Phases: `parse | compile | validate | simulate`.

### `POST /mission/run` — `"drive 10 meters"`

**Request:**

```json
{ "missionText": "drive 10 meters" }
```

**Response highlights (`ok: true`, HTTP 200):**

| Field                                         | Value                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| `data.intent.type`                            | `drive_distance`                                                               |
| `data.intent.distanceMeters`                  | `10`                                                                           |
| `data.script.commands`                        | Two `ROTATE` on `left_motor` / `right_motor`, speed `0.7`, duration `14000` ms |
| `data.pipeline.status`                        | `completed`                                                                    |
| `data.pipeline.phases.*`                      | All `success`                                                                  |
| `data.pipeline.missionStatus`                 | **`failed`** (undershoot — by design)                                          |
| `data.simulation.result.status`               | **`failed`**                                                                   |
| `data.simulation.result.actualDistanceMeters` | **`≈ 2.832`**                                                                  |
| `data.simulation.result.targetDistanceMeters` | `10`                                                                           |
| `data.simulation.reason`                      | `Undershoot: travelled 2.832 m, below success band minimum 9.8 m.`             |

**Important:** `ok: true` means the **API pipeline completed**. `missionStatus: "failed"` means the **simulated robot missed the target band** — this is honest reporting, not an HTTP error. The baseline compiler from EPIC-05 intentionally undershoots until EPIC-07 tuning.

### `POST /mission/run` — unsupported text (e.g. `"rotate 90 degrees"`)

HTTP **422**, `ok: false`, `error.phase: "parse"`, `error.code: "MISSION_PARSE_FAILED"`.

---

## Validation commands (Stream F — actual results)

### Monorepo quality gates

```bash
pnpm install      # OK
pnpm build        # OK — all packages + Next.js standalone
pnpm test         # OK — @modubot/api: 40 tests (5 files)
pnpm lint         # OK
pnpm typecheck    # OK
pnpm format:check # OK
```

**API test breakdown:**

| File                           | Tests                                          |
| ------------------------------ | ---------------------------------------------- |
| `productContracts.test.ts`     | 13                                             |
| `server.test.ts`               | 9 (health, domain, simulation/compiler smokes) |
| `productMissionScript.test.ts` | 8 (`/mission/parse`, `/script/compile`)        |
| `productSimulationRun.test.ts` | 5 (`/simulation/run`)                          |
| `productMissionRun.test.ts`    | 5 (`/mission/run`)                             |

### Docker Compose

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
```

**Result:** `modubot-ai-local-api-1` **healthy** on `:4000`, `modubot-ai-local-web-1` **running** on `:3000`. Only web + api started (no ai-lab profile).

### API smoke (Docker, localhost:4000)

| Check                                                      | Result                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| `GET /health`                                              | `{"status":"ok","service":"modubot-api",...}`                            |
| `GET /domain/mvp`                                          | `robotId: simple_car_v1`, drive_distance 10 m                            |
| `GET /simulation/smoke`                                    | Diagnostic undershoot ~2.832 m / 10 m                                    |
| `GET /compiler/smoke`                                      | Diagnostic parse + compile + sim summary                                 |
| `POST /mission/run` `{ "missionText": "drive 10 meters" }` | `ok: true`, pipeline completed, `missionStatus: failed`, actual ~2.832 m |

### Manual browser verification (http://localhost:3000)

| Scenario                              | Observed                                                                                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **"drive 10 meters"** → Run mission   | Pipeline Status: parse/compile/validate/simulate **success**; Simulation Result shows **Undershoot ~2.832 m**; telemetry preview table rendered |
| **"rotate 90 degrees"** → Run mission | Pipeline Error panel; `UNSUPPORTED_MISSION` at parse phase                                                                                      |
| Platform readiness                    | Collapsible `<details>` — domain/DSL/compiler/sim diagnostic panels preserved                                                                   |

---

## Final QA & documentation (Stream G)

Stream G re-ran the full acceptance matrix after Streams A–F, fixed stale copy left from pre-EPIC-06 readiness panels, and finalized docs under `docs/reports/`.

### Monorepo quality gates (2026-05-23)

| Command             | Result                                              |
| ------------------- | --------------------------------------------------- |
| `pnpm install`      | ✅ Lockfile up to date                              |
| `pnpm build`        | ✅ 8 packages + Next.js standalone                  |
| `pnpm test`         | ✅ 12 tasks — `@modubot/api` **40 tests** (5 files) |
| `pnpm lint`         | ✅ 8 packages                                       |
| `pnpm typecheck`    | ✅ 13 tasks                                         |
| `pnpm format:check` | ✅ (after Prettier on `EPIC-06.md`)                 |

### Docker & product API (unchanged from Stream F)

| Check                                                 | Result                                                                      |
| ----------------------------------------------------- | --------------------------------------------------------------------------- |
| `docker compose -f infra/docker-compose.local.yml ps` | **api** healthy `:4000`, **web** running `:3000`                            |
| Diagnostic GET smokes                                 | `/health`, `/domain/mvp`, `/simulation/smoke`, `/compiler/smoke` — HTTP 200 |
| `POST /mission/run` `"drive 10 meters"`               | `ok: true`, `missionStatus: failed`, actual **≈ 2.832 m**                   |
| ai-lab profile                                        | Not started — n8n/Ollama/Postgres remain optional                           |

### Stale-copy fixes (Stream G)

| Location                               | Change                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------- |
| `apps/api/src/routes/compiler.ts`      | Diagnostic `note` now points to product routes (was “arrives in EPIC-06”) |
| `apps/api/src/routes/simulation.ts`    | Same — references `POST /simulation/run`, `/mission/run`                  |
| `apps/api/src/contracts/productApi.ts` | Registry comment updated (routes delivered)                               |
| `apps/web/src/lib/*-readiness.ts`      | `nextEpic` → **EPIC-07** (simulation, compiler, DSL panels)               |

Historical epic reports (EPIC-03…05) retain forward-looking “deferred to EPIC-06” wording as **point-in-time** completion snapshots — see this report for current product API status.

### Docs in `docs/reports/`

| File                                          | Stream G update                                |
| --------------------------------------------- | ---------------------------------------------- |
| [EPIC-06.md](./EPIC-06.md)                    | Stream G section + streams A–G (this document) |
| [README.md](./README.md)                      | Index row → **Streams A–G**                    |
| [development-plan.md](../development-plan.md) | EPIC-06 DONE + completion report link          |

Cross-epic handoff: [epic-05-parser-compiler.md](./epic-05-parser-compiler.md) follow-up items listed under **Follow-up — EPIC-07** below.

---

## Explicitly not implemented

EPIC-06 did **not** implement:

- EPIC-07 script optimizer / training loop / parameter mutation
- EPIC-08 local PyTorch AI controller
- EPIC-09 Ollama engineering critic / n8n workflows
- PixiJS or canvas telemetry replay (EPIC-10)
- Run history persistence or database storage
- Robot constructor / custom robot selection beyond `simple_car_v1`
- OpenAPI spec generation (typed client in web is sufficient for MVP)
- AI-assisted parsing (rule-based parser from EPIC-05 only)
- Separate validate-only product route (validation runs inside compile + simulation paths)

---

## Decisions and constraints

| Decision                                      | Rationale                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `missionText` request field                   | Consistent product naming; avoids ambiguous `text`                        |
| Mission `failed` → HTTP 200 on `/mission/run` | Pipeline succeeded; physical outcome reported in `pipeline.missionStatus` |
| Web calls `/mission/run` only                 | Single orchestration boundary; no local compiler/sim                      |
| Diagnostic smokes retained                    | CI and Docker health without product POST bodies                          |
| Docker baseline = web + api                   | EPIC-01 contract; ai-lab optional                                         |
| `LLM_PROVIDER=mock` default                   | CI/local without Ollama                                                   |
| Undershoot unchanged                          | Compiler baseline from EPIC-05; EPIC-07 owns tuning                       |

Architectural constraints preserved:

- TypeScript strict mode (`exactOptionalPropertyTypes`) — optional fields via conditional spread in handlers
- CI does not require Docker, Ollama, n8n, Postgres, model downloads, or API keys
- `@modubot/compiler` / `@modubot/sim` stay server-side only

---

## Follow-up — EPIC-07 Training Loop / Script Optimizer

### What EPIC-07 can rely on

| Delivered in EPIC-06             | Use in EPIC-07                                                       |
| -------------------------------- | -------------------------------------------------------------------- |
| `POST /mission/run`              | Baseline run to compare against optimized scripts                    |
| `POST /simulation/run`           | Re-run after parameter patches without re-parse                      |
| Product error phases             | Optimizer can fail fast at compile/validate with same envelope       |
| Web runtime UI                   | Extend with multi-run session, patch suggestions, best-run selection |
| Honest `missionStatus: failed`   | Optimizer goal: move actual distance into [9.8, 10.2] m band         |
| Telemetry in simulation response | Reward/metrics input for heuristic or later RL                       |

### EPIC-07 should implement

- Heuristic mutation of `speed` / `durationMs` on compiled motor commands (**no neural weights**)
- Multi-run loop: parse → compile → simulate → patch → re-simulate
- Run history in session (in-memory or lightweight store)
- Web panel for optimizer progress and best run
- Optional: dedicated product routes for patch application if pipeline splits

### Open notes for EPIC-07

- Baseline undershoot (~2.832 m) is the starting point — success criterion remains mission tolerance ±0.2 m
- Keep product API backward compatible; add optimizer fields rather than breaking `/mission/run`
- Do not pull Ollama or PyTorch into EPIC-07 (Levels B/C are EPIC-08/09)

---

## Related documents

- [epic-05-parser-compiler.md](./epic-05-parser-compiler.md) — parser/compiler this epic exposes via API
- [epic-03-simulation-core.md](./epic-03-simulation-core.md) — simulation engine
- [development-plan.md](../development-plan.md) — epic roadmap
- [devops-architecture.md](../devops-architecture.md) — Docker-first local lab
- [ai-architecture.md](../ai-architecture.md) — two-layer AI (deferred to EPIC-08/09)
