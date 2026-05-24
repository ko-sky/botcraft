# EPIC-02 — Domain Model & Zod Schemas

> **Status:** DONE  
> **Streams:** A (domain) · B (API) · C (web) · D (DevOps) · E (docs)

## Goal

Establish the source-of-truth domain contract for MVP-0 — fixed two-wheel car, mission «Drive 10 meters» — as Zod schemas and typed fixtures in `@modubot/domain`, and prove that backend and frontend can consume them without implementing simulation, DSL, compiler, or runtime execution.

---

## Streams completed

| Stream | Focus                                   | Status |
| ------ | --------------------------------------- | ------ |
| **A**  | Core domain model in `packages/domain`  | DONE   |
| **B**  | Backend integration — `GET /domain/mvp` | DONE   |
| **C**  | Frontend domain baseline screen         | DONE   |
| **D**  | Dependencies, CI, Docker wiring         | DONE   |
| **E**  | Completion report (this document)       | DONE   |

Recommended execution order: A → (B ∥ C ∥ D) → D final validation → E.

---

## Delivered artifacts

### Package — `@modubot/domain`

| Path                                        | Purpose                                             |
| ------------------------------------------- | --------------------------------------------------- |
| `packages/domain/src/constants.ts`          | Stable IDs, default simulation timing constants     |
| `packages/domain/src/schemas/robot.ts`      | Robot modules, physics, `RobotDefinition`           |
| `packages/domain/src/schemas/mission.ts`    | `MissionIntent`, `MissionDefinition`                |
| `packages/domain/src/schemas/world.ts`      | `WorldDefinition`, `TargetDistanceLine`             |
| `packages/domain/src/schemas/simulation.ts` | `SimulationConfig`, telemetry, results              |
| `packages/domain/src/schemas/validation.ts` | `ValidationIssue`, `ValidationResult`               |
| `packages/domain/src/fixtures/simpleCar.ts` | MVP robot, mission, world, sim config fixtures      |
| `packages/domain/src/index.ts`              | Public exports                                      |
| `packages/domain/src/domain.test.ts`        | Schema + example JSON compatibility tests (8 tests) |

### API — diagnostic route

| Path                            | Purpose                                         |
| ------------------------------- | ----------------------------------------------- |
| `apps/api/src/routes/domain.ts` | `GET /domain/mvp`, `buildMvpBaselineResponse()` |
| `apps/api/src/server.ts`        | Registers domain routes alongside `/health`     |

### Web — domain readiness screen

| Path                                  | Purpose                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `apps/web/src/lib/domain-baseline.ts` | Imports domain fixtures, formatting helpers                                           |
| `apps/web/src/app/page.tsx`           | Training Lab panels: Domain Baseline, Robot, Mission, Simulation Contract, Next Epics |
| `apps/web/next.config.ts`             | `transpilePackages: ["@modubot/domain", …]`                                           |

### DevOps

| Path                           | Change                                                                 |
| ------------------------------ | ---------------------------------------------------------------------- |
| `apps/api/package.json`        | `@modubot/domain` workspace dependency                                 |
| `apps/web/package.json`        | `@modubot/domain` workspace dependency                                 |
| `packages/domain/package.json` | `zod` dependency                                                       |
| `apps/api/Dockerfile`          | Build + copy `@modubot/domain` (dist + node_modules for runtime `zod`) |
| `apps/web/Dockerfile`          | Build `@modubot/domain` before web                                     |

EPIC-00 example JSON under `examples/` was **not modified** — schemas align with existing files.

---

## Domain entities implemented

| Entity                       | MVP | Notes                                       |
| ---------------------------- | --- | ------------------------------------------- |
| `RobotDefinition`            | ✅  | Fixed `simple_car_v1` fixture               |
| `MotorModule`                | ✅  | `left_motor`, `right_motor`                 |
| `BatteryModule`              | ✅  | On robot fixture                            |
| `ChassisModule`              | ✅  | Schema only; not on `simple_car_v1` fixture |
| `RobotPhysicsConfig`         | ✅  | Mass, dimensions, wheel, friction           |
| `MissionIntent`              | ✅  | `drive_distance` only                       |
| `DriveDistanceMissionIntent` | ✅  | forward 10 m, ±0.2 m                        |
| `MissionDefinition`          | ✅  | Wrapper with `missionId`, `sourceText`      |
| `WorldDefinition`            | ✅  | `flat_2d`, start (0,0), targets             |
| `TargetDistanceLine`         | ✅  | Axis X target line                          |
| `SimulationConfig`           | ✅  | tick, telemetry interval, max duration      |
| `TelemetryPoint`             | ✅  | Shape only; no runtime emission             |
| `SimulationResult`           | ✅  | Shape only; no runtime production           |
| `ValidationIssue`            | ✅  |                                             |
| `ValidationResult`           | ✅  | Discriminated union on `ok`                 |

**Not implemented in EPIC-02** (deferred to later epics): `ModuleCommand`, `ModuleScript`, `TrainingRun`, `ScriptPatchSuggestion`, `MissionIntentDraft`.

---

## Schemas implemented

All schemas use **Zod** with TypeScript types inferred via `z.infer`. Parse helpers exported where useful (`parseRobotDefinition`, `parseMissionIntent`, etc.).

| Schema file     | Key exports                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `robot.ts`      | `robotDefinitionSchema`, `motorModuleSchema`, `batteryModuleSchema`, `chassisModuleSchema`, `robotModuleSchema`, `robotPhysicsConfigSchema` |
| `mission.ts`    | `driveDistanceMissionIntentSchema`, `missionIntentSchema`, `missionDefinitionSchema`                                                        |
| `world.ts`      | `worldDefinitionSchema`, `targetDistanceLineSchema`                                                                                         |
| `simulation.ts` | `simulationConfigSchema`, `telemetryPointSchema`, `simulationResultSchema`, `defaultSimulationConfig`                                       |
| `validation.ts` | `validationIssueSchema`, `validationResultSchema`                                                                                           |

Dependency: `zod ^3.25.67` declared only on `@modubot/domain`. API keeps its own `zod` for env validation; web consumes domain via Next transpilation (no direct `zod` dependency).

---

## Fixtures validated

| Fixture                      | Location                | Aligns with                                   |
| ---------------------------- | ----------------------- | --------------------------------------------- |
| `simpleCarV1RobotDefinition` | `fixtures/simpleCar.ts` | `examples/robots/simple-car-v1.json`          |
| `drive10mMissionIntent`      | `fixtures/simpleCar.ts` | intent in `examples/missions/drive-10m.json`  |
| `drive10mMissionDefinition`  | `fixtures/simpleCar.ts` | full `examples/missions/drive-10m.json`       |
| `drive10mWorldDefinition`    | `fixtures/simpleCar.ts` | derived from simulation-assumptions + mission |
| `drive10mSimulationConfig`   | `fixtures/simpleCar.ts` | `defaultSimulationConfig` (tick 16 ms)        |

Domain tests load EPIC-00 JSON from `examples/` and assert schema compatibility.

---

## API integration

- **Dependency:** `apps/api` → `@modubot/domain` (workspace)
- **Route:** `GET /domain/mvp` — diagnostic MVP baseline (no mission execution)
- **Response shape:**

```json
{
  "robotId": "simple_car_v1",
  "missionType": "drive_distance",
  "targetDistanceMeters": 10,
  "toleranceMeters": 0.2,
  "simulation": { "deterministic": true }
}
```

- **`GET /health`** unchanged; tests still pass.
- **Tests:** `apps/api/src/server.test.ts` — 2 tests (health + domain/mvp).

---

## Web integration

- **Dependency:** `apps/web` → `@modubot/domain` (workspace)
- **Page:** Training Lab placeholder updated to domain readiness screen
- **Displays:** robot ID, mission type, target 10 m, tolerance ±0.2 m, module list, simulation contract (deterministic, fixed timestep), next epics roadmap
- **Data source:** direct fixture imports from `@modubot/domain` (no typed mocks required)
- **`ApiStatus`** polling unchanged

---

## DevOps validation

### Package dependency graph

```
packages/domain  →  zod
apps/api         →  @modubot/domain, @modubot/shared, zod (env only)
apps/web         →  @modubot/domain, @modubot/shared
```

Turborepo `build` / `test` / `typecheck` use `dependsOn: ["^build"]` — domain builds before api and web.

### Commands run (2026-05-23)

| Command                               | Result                                       |
| ------------------------------------- | -------------------------------------------- |
| `pnpm install`                        | ✅ Done                                      |
| `pnpm --filter @modubot/domain build` | ✅                                           |
| `pnpm --filter @modubot/domain test`  | ✅ 8 passed                                  |
| `pnpm --filter @modubot/api build`    | ✅                                           |
| `pnpm --filter @modubot/api test`     | ✅ 2 passed                                  |
| `pnpm --filter @modubot/web build`    | ✅                                           |
| `pnpm build`                          | ✅ 7 packages                                |
| `pnpm test`                           | ✅ 8 tasks                                   |
| `pnpm lint`                           | ✅ 7 packages                                |
| `pnpm typecheck`                      | ✅ 9 tasks                                   |
| `pnpm format:check`                   | ✅ All matched files use Prettier code style |

### Docker Compose

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
curl http://localhost:4000/health       # HTTP 200
curl http://localhost:4000/domain/mvp   # HTTP 200
```

Services running: **api** (healthy), **web**. n8n / Ollama / Postgres remain in profile `ai-lab` only. `LLM_PROVIDER=mock` unchanged.

**Docker fix (Stream D):** API runner copies `packages/domain/node_modules` so runtime resolves `zod` imported by compiled domain schemas.

---

## Explicitly not implemented

EPIC-02 did **not** implement:

- Physics simulation
- Rapier integration
- Module command DSL
- Mission parser
- Script compiler
- Simulation runner API (product routes beyond diagnostic `/domain/mvp`)
- Training loop
- Optimizer
- AI parser
- Robot constructor
- Mission input execution UI
- Simulation / training UI behavior
- Telemetry replay or run history persistence

---

## Decisions and constraints

| Decision                               | Rationale                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| Zod schemas in `@modubot/domain` only  | Single source of truth; api/web import domain, not duplicate schemas             |
| `ValidationIssue` + field `issues`     | Stream A naming; differs from EPIC-00 doc (`ValidationError` / `errors`)         |
| `MissionDefinition` wrapper            | Matches `examples/missions/drive-10m.json` (`missionId`, `sourceText`, `intent`) |
| `ChassisModule` schema without fixture | Future-facing module type; MVP robot uses `physics` for dimensions               |
| `WorldDefinition` added                | Not in EPIC-00 types doc; derived from simulation-assumptions for EPIC-03        |
| `/domain/mvp` diagnostic only          | Proves backend consumption; not a product simulation endpoint                    |
| Web imports fixtures directly          | Next `transpilePackages` bundles domain; no mock layer needed                    |
| No EPIC-03/04/05 code in EPIC-02       | Domain contract + wiring only                                                    |

Architectural constraints preserved:

- `packages/domain` does not depend on apps, dsl, sim, training, or api
- TypeScript strict mode unchanged
- CI does not require Docker, Ollama, or n8n

---

## Follow-up — EPIC-03 Simulation Core

### What EPIC-03 can rely on

EPIC-03 (`packages/sim`) should import from `@modubot/domain`:

| Contract                                       | Use in EPIC-03                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| `RobotDefinition`                              | Input robot params (`simpleCarV1RobotDefinition`)                   |
| `MissionIntent` / `drive10mMissionIntent`      | Success criteria (10 m ±0.2 m)                                      |
| `WorldDefinition` / `drive10mWorldDefinition`  | Start pose, target line                                             |
| `SimulationConfig` / `defaultSimulationConfig` | Fixed timestep (16 ms), telemetry interval, max duration            |
| `TelemetryPoint`                               | Emit per tick                                                       |
| `SimulationResult`                             | Return pass/fail + metrics + telemetry array                        |
| `ValidationResult`                             | Optional pre-sim validation hook shape (validator logic in EPIC-04) |

**Fixtures ready for golden tests:**

- `simpleCarV1RobotDefinition` — robot for `drive-10m-initial-script.json`
- `drive10mMissionIntent` — target distance and tolerance band [9.8, 10.2] m

**Reference script (not in domain package):** `examples/scripts/drive-10m-initial-script.json` — EPIC-03/04 will need `ModuleScript` / `ModuleCommand` schemas (EPIC-04 DSL) or interim sim-local types until DSL lands.

### Suggested EPIC-03 first steps

1. Add `@modubot/sim` dependency on `@modubot/domain`
2. Implement deterministic 2D integrator per [simulation-assumptions.md](../simulation-assumptions.md)
3. Execute `ROTATE` commands from initial script JSON
4. Emit `TelemetryPoint[]` and produce `SimulationResult`
5. Golden test: same script + config → identical result twice

### Open issues / notes for EPIC-03

- **`ModuleCommand` / `ModuleScript`** are documented in [domain-model.md](../domain-model.md) but intentionally omitted from EPIC-02; decide whether EPIC-03 adds minimal command types to domain or EPIC-04 owns them and sim accepts a narrow internal shape until then.
- **Success band** is defined on mission intent (`distanceMeters`, `toleranceMeters`); sim should read from intent, not hardcode 10/0.2.
- **Floating-point tolerance** for determinism golden tests should be documented in sim package (per simulation-assumptions.md).

---

## Related documents

- [domain-model.md](../domain-model.md) — product entity reference (EPIC-00)
- [simulation-assumptions.md](../simulation-assumptions.md) — physics and success criteria
- [development-plan.md](../development-plan.md) — epic roadmap
- [EPIC-01.md](./EPIC-01.md) — monorepo baseline
