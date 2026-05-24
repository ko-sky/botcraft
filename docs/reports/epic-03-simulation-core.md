# EPIC-03 — Simulation Core

> **Status:** DONE  
> **Streams:** A (architecture) · B (physics) · C (reference script) · D (telemetry/result/golden) · E (API smoke) · F (web readiness) · G (DevOps/Docker) · H (docs)

## Goal

Deliver a deterministic MVP simulation core in `@modubot/sim` that executes the EPIC-00 reference motor script against domain contracts (`RobotDefinition`, `MissionIntent`, `WorldDefinition`, `SimulationConfig`), emits validated `TelemetryPoint[]`, produces `SimulationResult`, and integrates with API smoke diagnostics and frontend readiness — without product simulation routes, training, DSL, or runtime UI.

---

## Streams completed

| Stream | Focus                                                     | Status |
| ------ | --------------------------------------------------------- | ------ |
| **A**  | Simulation package architecture (`packages/sim`)          | DONE   |
| **B**  | Deterministic fixed-step car physics (differential drive) | DONE   |
| **C**  | Reference script load, normalize, validate, execute       | DONE   |
| **D**  | Telemetry, result builder, golden tests                   | DONE   |
| **E**  | Backend smoke — `GET /simulation/smoke`                   | DONE   |
| **F**  | Frontend readiness (static sample, no execution UI)       | DONE   |
| **G**  | Monorepo build/test/CI/Docker wiring for `@modubot/sim`   | DONE   |
| **H**  | Completion report (this document)                         | DONE   |

Recommended execution order: A → B → C → D → (E ∥ F ∥ G) → H.

---

## Delivered artifacts

### Package — `@modubot/sim`

| Path                                                           | Purpose                                                         |
| -------------------------------------------------------------- | --------------------------------------------------------------- |
| `packages/sim/src/engine/SimulationEngine.ts`                  | `SimulationEngine` interface + `SimulationEngineResult`         |
| `packages/sim/src/engine/runSimulation.ts`                     | `DriveDistanceSimulationEngine`, `runDriveDistanceSimulation()` |
| `packages/sim/src/context/createSimulationContext.ts`          | Builds execution context from domain input                      |
| `packages/sim/src/context/simulationContextTypes.ts`           | `SimulationInput`, `SimulationExecutionContext`                 |
| `packages/sim/src/physics/simulateDriveDistance.ts`            | Fixed-step integrator loop                                      |
| `packages/sim/src/physics/kinematics.ts`                       | Linear/angular speed from motor outputs                         |
| `packages/sim/src/physics/motorControl.ts`                     | Active motor speeds from script timeline                        |
| `packages/sim/src/physics/carState.ts`                         | Car state + stop reasons                                        |
| `packages/sim/src/physics/constants.ts`                        | Kinematic baseline constants                                    |
| `packages/sim/src/input/mvpMotorScriptInput.ts`                | Interim `MvpMotorScriptInput` (not final DSL)                   |
| `packages/sim/src/input/normalizeMvpMotorScriptJson.ts`        | JSON aliases (`operation`→`op`, `module_id`→`moduleId`)         |
| `packages/sim/src/input/validateMvpMotorScript.ts`             | Pre-sim script validation                                       |
| `packages/sim/src/input/loadMvpMotorScript.ts`                 | Load/parse/validate reference script from disk or JSON          |
| `packages/sim/src/reference/runReferenceDrive10mSimulation.ts` | Convenience runner for golden tests                             |
| `packages/sim/src/result/buildSimulationResult.ts`             | Status, reason, `SimulationResult` assembly                     |
| `packages/sim/src/fixtures/reference-drive-10m.golden.json`    | Committed golden snapshot for reference script                  |
| `packages/sim/src/sim.test.ts`                                 | Reference script + physics tests (10 tests)                     |
| `packages/sim/src/golden.test.ts`                              | Determinism + golden snapshot tests (8 tests)                   |
| `packages/sim/src/index.ts`                                    | Public exports                                                  |

**Dependency:** `@modubot/domain` only (runtime). `@types/node` (dev) for `node:fs/path/url` in Docker builds.

### API — diagnostic smoke route

| Path                                | Purpose                                         |
| ----------------------------------- | ----------------------------------------------- |
| `apps/api/src/routes/simulation.ts` | `runSimulationSmoke()`, `GET /simulation/smoke` |
| `apps/api/src/server.ts`            | Registers simulation routes                     |
| `apps/api/src/server.test.ts`       | Smoke + health + domain tests (4 tests)         |

Reference script is **inlined** in `simulation.ts` so Docker runtime does not read `examples/` from disk.

### Web — readiness update (no execution UI)

| Path                                       | Purpose                                          |
| ------------------------------------------ | ------------------------------------------------ |
| `apps/web/src/lib/simulation-readiness.ts` | Static golden sample + readiness copy            |
| `apps/web/src/app/page.tsx`                | Simulation Core panel, Sample Result (read-only) |
| `apps/web/src/app/globals.css`             | Readiness badge + layout                         |

Web does **not** depend on `@modubot/sim` and does **not** call simulation APIs.

### DevOps

| Path                        | Change                                                          |
| --------------------------- | --------------------------------------------------------------- |
| `apps/api/package.json`     | `@modubot/sim` workspace dependency                             |
| `apps/api/Dockerfile`       | Build `@modubot/sim`; copy `packages/sim/dist` + `node_modules` |
| `packages/sim/package.json` | `@types/node` devDependency for isolated Docker `tsc`           |

EPIC-00 example JSON under `examples/` was **not modified**.

---

## Simulation engine architecture

```
SimulationInput (domain fixtures + MvpMotorScriptInput)
        │
        ▼
createSimulationContext()
        │
        ▼
DriveDistanceSimulationEngine.run()
        │
        ▼
simulateDriveDistance()  ── fixed-step loop (tickMs from SimulationConfig)
        │
        ├── motorControl: active speeds from script timeline
        ├── kinematics: center linear + angular velocity
        ├── integrate position, heading, distanceTravelledMeters
        ├── battery drain (proportional to motor power)
        └── sample TelemetryPoint[] at telemetryIntervalMs
        │
        ▼
buildDriveDistanceRunOutcome() → SimulationEngineResult
        ├── result: SimulationResult (Zod-validated)
        ├── telemetry: TelemetryPoint[]
        ├── telemetryDetails: SimTelemetryDetail[] (motor speeds, battery %)
        ├── toleranceMeters, batteryUsedPercent
        └── reason?: human-readable failure (when status === "failed")
```

**Public contract:** `SimulationEngine` interface in `SimulationEngine.ts` — EPIC-06+ can wrap or extend without changing physics internals.

**Mission type:** `drive_distance` only (MVP).

---

## Physics assumptions

Implemented per [simulation-assumptions.md](../simulation-assumptions.md) with these concrete choices:

| Assumption             | EPIC-03 implementation                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------- |
| Dimension              | 2D top-down; start at world origin, heading 0 (forward +X)                              |
| Integrator             | Fixed timestep — `drive10mSimulationConfig.tickMs` = **16 ms**                          |
| Determinism            | No randomness; same input → identical output (golden-tested)                            |
| Drive model            | Differential drive: equal motor speeds → straight line                                  |
| Wheel speed            | `FULL_MOTOR_REVOLUTIONS_PER_SECOND = 1.0` at normalized speed 1.0 × `wheelRadiusMeters` |
| Friction               | Scales max speed: `(1 - frictionCoefficient)`                                           |
| Motor command          | `ROTATE` only — `speed` clamped to module `maxSpeed`, active for `durationMs`           |
| Script completion      | Full script runs to completion (no early stop when entering success band)               |
| Battery                | Drains at `MOTOR_POWER_WH_PER_NORMALIZED_SECOND` per normalized motor draw              |
| Stop reasons           | `script_complete`, `battery_depleted`, `max_duration`                                   |
| Success criteria       | Read from `MissionIntent` — target 10 m, tolerance ±0.2 m → band **[9.8, 10.2] m**      |
| Collisions / obstacles | None                                                                                    |
| Rapier                 | Not used                                                                                |

**Important:** Physics constants are **not tuned** to make the naive reference script succeed. Undershoot is intentional — optimizer/training in EPIC-07 is expected to improve scripts.

---

## Reference script execution

**Source file:** `examples/scripts/drive-10m-initial-script.json` (unchanged from EPIC-00)

**Normalized commands:**

```json
{
  "scriptId": "drive_10m_initial",
  "robotId": "simple_car_v1",
  "commands": [
    { "moduleId": "left_motor", "op": "ROTATE", "speed": 0.7, "durationMs": 14000 },
    { "moduleId": "right_motor", "op": "ROTATE", "speed": 0.7, "durationMs": 14000 }
  ]
}
```

**Interim input type:** `MvpMotorScriptInput` in `@modubot/sim` — accepts EPIC-00 JSON with alias normalization (`operation`→`op`, `module_id`→`moduleId`). Validated locally before simulation (`validateMvpMotorScriptInput`).

### Reference script outcome

| Metric           | Value                                                              |
| ---------------- | ------------------------------------------------------------------ |
| **Status**       | **`failed`** (undershoot)                                          |
| Target           | 10 m                                                               |
| Actual distance  | ~2.832 m                                                           |
| Error            | ~−7.168 m                                                          |
| Duration         | 14 000 ms (full script)                                            |
| Telemetry points | 876                                                                |
| Battery used     | ~0.98 Wh (~0.98% of capacity)                                      |
| **Reason**       | `Undershoot: travelled 2.832 m, below success band minimum 9.8 m.` |

Golden snapshot: `packages/sim/src/fixtures/reference-drive-10m.golden.json`.

---

## Telemetry emitted

Each sample is a domain `TelemetryPoint` validated with `telemetryPointSchema`:

| Field                     | Source                                |
| ------------------------- | ------------------------------------- |
| `timeMs`                  | Simulation clock                      |
| `x`, `y`                  | Position (meters)                     |
| `headingRad`              | Car heading                           |
| `velocityMps`             | Center linear speed                   |
| `batteryRemainingWh`      | Remaining capacity                    |
| `distanceTravelledMeters` | Integrated path distance along motion |

**Extended detail** (`SimTelemetryDetail`, sim-local): `leftMotorSpeed`, `rightMotorSpeed`, `batteryChargePercent`.

Sampling: every `telemetryIntervalMs` (from `SimulationConfig`, default aligned with domain fixture).

---

## Result calculation

1. **Status** — `evaluateMissionStatus()`: `success` only if final distance within `[target − tolerance, target + tolerance]` and stop reason is not `battery_depleted`; otherwise `failed`.
2. **Metrics** — `actualDistanceMeters`, `errorMeters` (= actual − target), `durationMs`, `batteryUsedWh`.
3. **Reason** — `evaluateFailureReason()` for failures: undershoot, overshoot, battery depleted, max duration exceeded.
4. **Validation** — `simulationResultSchema.parse()` and per-point `telemetryPointSchema.parse()` before return.

---

## Tests and determinism validation

### `@modubot/sim` — 18 tests (2 files)

| File             | Coverage                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `sim.test.ts`    | Script parsing, validation errors, physics behavior, reference run                             |
| `golden.test.ts` | Identical runs twice, schema validation, tolerance band logic, golden match, maxDurationMs cap |

Key golden assertions:

- Same input → identical `result`, `telemetry`, `telemetryDetails` twice
- Committed golden JSON matches live reference run (unless `UPDATE_GOLDEN=1`)
- Invalid script (missing left motor) throws before simulation
- `maxDurationMs` respected with documented reason

### `@modubot/api` — 4 tests

- `GET /health`
- `GET /domain/mvp`
- `@modubot/sim` import + smoke payload shape
- `GET /simulation/smoke` HTTP 200

---

## API integration

- **Dependency:** `apps/api` → `@modubot/sim`, `@modubot/domain`
- **Route:** `GET /simulation/smoke` — diagnostic only (not product API)
- **Response shape (2026-05-23 Docker run):**

```json
{
  "diagnostic": true,
  "note": "Diagnostic-only smoke run. Product simulation API arrives in EPIC-06.",
  "status": "failed",
  "targetDistanceMeters": 10,
  "actualDistanceMeters": 2.8324599364765253,
  "errorMeters": -7.167540063523475,
  "toleranceMeters": 0.2,
  "durationMs": 14000,
  "telemetrySamples": 876,
  "batteryUsedPercent": 0.9800000000002029,
  "reason": "Undershoot: travelled 2.832 m, below success band minimum 9.8 m."
}
```

- **`GET /health`** and **`GET /domain/mvp`** unchanged.

---

## Web update

Training Lab (Stream F):

- **Simulation Core** panel — status ready, engine/input/output summary, `@modubot/sim` package name
- **Sample Result (read-only)** — static copy of golden fixture (no live run, no API calls)
- **Domain Baseline** panels unchanged
- **`ApiStatus`** polling `/health` unchanged
- No Run Simulation button, no replay, no PixiJS

---

## DevOps validation

### Package dependency graph

```
packages/domain  →  zod
packages/sim     →  @modubot/domain
apps/api         →  @modubot/sim, @modubot/domain, @modubot/shared, zod (env)
apps/web         →  @modubot/domain, @modubot/shared  (no @modubot/sim)
```

Turborepo `build` / `test` / `typecheck` use `dependsOn: ["^build"]` — domain builds before sim; sim builds before api.

### Commands run (2026-05-23)

| Command                            | Result                                       |
| ---------------------------------- | -------------------------------------------- |
| `pnpm install`                     | ✅ Done                                      |
| `pnpm --filter @modubot/sim build` | ✅                                           |
| `pnpm --filter @modubot/sim test`  | ✅ 18 passed                                 |
| `pnpm --filter @modubot/api test`  | ✅ 4 passed                                  |
| `pnpm --filter @modubot/web build` | ✅                                           |
| `pnpm build`                       | ✅ 7 packages                                |
| `pnpm test`                        | ✅ 9 tasks                                   |
| `pnpm lint`                        | ✅ 7 packages                                |
| `pnpm typecheck`                   | ✅ 10 tasks                                  |
| `pnpm format:check`                | ✅ All matched files use Prettier code style |

### Docker Compose

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
curl http://localhost:4000/health              # HTTP 200
curl http://localhost:4000/domain/mvp          # HTTP 200
curl http://localhost:4000/simulation/smoke      # HTTP 200
```

Services running: **api** (healthy), **web**. n8n / Ollama / Postgres remain in profile `ai-lab` only. `LLM_PROVIDER=mock` unchanged.

**Docker fixes (Stream G):**

- `@types/node` on `@modubot/sim` for isolated Alpine `tsc` build
- API runner copies `packages/sim/node_modules` (workspace link to `@modubot/domain`) alongside existing `packages/domain/node_modules` (runtime `zod`)

**Cleanup:** Removed stray compiled `.js`/`.d.ts` artifacts from `packages/domain/src/` that broke `format:check`.

---

## Explicitly not implemented

EPIC-03 did **not** implement:

- Final **Module Command DSL** (`ModuleScript` / `ModuleCommand` in `@modubot/dsl`)
- **Mission parser**
- **Script compiler**
- **Simulation runner product API** (EPIC-06 routes: parse, compile, validate, simulate)
- **Training loop**
- **Optimizer**
- **AI parser**
- **Robot constructor**
- **Obstacles**
- **Collisions**
- **Rapier** integration
- **Telemetry replay UI**
- **PixiJS** simulation UI
- Run Simulation button / live frontend execution
- Run history persistence

---

## Decisions and constraints

| Decision                                  | Rationale                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| `MvpMotorScriptInput` interim type in sim | EPIC-04 owns real DSL; sim must run before DSL lands                      |
| Reference script **fails** (undershoot)   | Naive script is baseline for EPIC-07 optimizer; physics not tuned to pass |
| No early stop in success band             | Full script duration always simulated                                     |
| Success band from `MissionIntent`         | No hardcoded 10/0.2 in physics                                            |
| `GET /simulation/smoke` diagnostic only   | Product API deferred to EPIC-06                                           |
| Web uses static golden copy               | No `@modubot/sim` in browser bundle; no simulation API from frontend      |
| Inline reference script in API Docker     | Avoids filesystem dependency on `examples/` at runtime                    |
| Custom kinematic integrator               | Rapier explicitly out of scope for EPIC-03                                |
| `SimTelemetryDetail` sim-local            | Extra motor/battery fields beyond domain `TelemetryPoint` for inspection  |

Architectural constraints preserved:

- `@modubot/sim` depends only on `@modubot/domain` (runtime)
- TypeScript strict mode unchanged
- CI does not require Docker, Ollama, or n8n

---

## Follow-up — EPIC-04 Module Command DSL

### What EPIC-04 can rely on

| Delivered in EPIC-03                           | Use in EPIC-04                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------- |
| `SimulationEngine` interface                   | Stable entry point for validated scripts                                  |
| `runDriveDistanceSimulation()`                 | End-to-end run after DSL validation                                       |
| `MvpMotorScriptInput` behavior                 | Reference for command shape until replaced                                |
| `normalizeMvpMotorScriptJson()`                | Alias handling pattern for EPIC-00 JSON compatibility                     |
| `validateMvpMotorScriptInput()`                | Pre-sim checks to migrate into DSL validator                              |
| `runReferenceDrive10mSimulation()`             | Regression baseline for DSL changes                                       |
| `SimulationResult` + `TelemetryPoint` emission | Proof domain schemas work at runtime                                      |
| Golden determinism tests                       | DSL changes must not break deterministic reference outcome without intent |

### EPIC-04 should

1. Define formal **`ModuleScript` / `ModuleCommand`** schemas in `@modubot/dsl` (or domain, per EPIC-04 design).
2. **Replace or formalize** interim `MvpMotorScriptInput` — sim should accept DSL-validated scripts.
3. Add static validator with structured error codes (speed range, duration, module existence, op support).
4. Keep `examples/scripts/drive-10m-initial-script.json` compatible or document migration.

### Open issues / notes for EPIC-04

- Decide whether validated scripts live in `@modubot/dsl` types only or also get domain exports.
- DSL validator should fail fast like `MvpMotorScriptValidationError` before calling sim.
- Reference script will remain **failed** until EPIC-07 tuning or better scripts — DSL alone does not fix distance.

---

## Related documents

- [simulation-assumptions.md](../simulation-assumptions.md) — physics intent (EPIC-00)
- [EPIC-02.md](./EPIC-02.md) — domain contracts EPIC-03 consumes
- [development-plan.md](../development-plan.md) — epic roadmap
- [architecture.md](../architecture.md) — pipeline overview
