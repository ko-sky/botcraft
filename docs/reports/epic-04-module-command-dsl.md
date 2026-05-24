# EPIC-04 — Module Command DSL

> **Status:** DONE  
> **Streams:** A (architecture) · B (schemas) · C (validation) · D (legacy compatibility) · E (sim integration) · F (API smoke) · G (web readiness) · H (DevOps/Docker) · I (docs)

## Goal

Deliver a formal **Module Command DSL** in `@modubot/dsl` — Zod schemas, static robot/module validation, legacy EPIC-00 script normalization, and pretty-printing — and wire it into simulation and API smoke diagnostics without implementing mission parsing, compilation, product simulation routes, or runtime UI.

---

## Streams completed

| Stream | Focus                                                     | Status |
| ------ | --------------------------------------------------------- | ------ |
| **A**  | DSL package architecture (`packages/dsl`)                 | DONE   |
| **B**  | `ModuleScript` & `MotorRotateCommand` Zod schemas         | DONE   |
| **C**  | Static validation — `validateModuleScript(script, robot)` | DONE   |
| **D**  | Legacy EPIC-00 JSON compatibility                         | DONE   |
| **E**  | `@modubot/sim` accepts formal `ModuleScript`              | DONE   |
| **F**  | API smoke — legacy script → DSL → sim                     | DONE   |
| **G**  | Frontend DSL readiness panel (no execution UI)            | DONE   |
| **H**  | Monorepo build/test/CI/Docker wiring for `@modubot/dsl`   | DONE   |
| **I**  | Completion report (this document)                         | DONE   |

Recommended execution order: A → B → C → D → E → (F ∥ G ∥ H) → I.

---

## Delivered artifacts

### Package — `@modubot/dsl`

| Path                                                            | Purpose                                                            |
| --------------------------------------------------------------- | ------------------------------------------------------------------ |
| `packages/dsl/src/constants.ts`                                 | `DEFAULT_MODULE_SCRIPT_VERSION`, `MVP_MODULE_COMMAND_OPS`          |
| `packages/dsl/src/schemas/commands.ts`                          | `motorRotateCommandSchema`, `moduleCommandSchema`, parse helpers   |
| `packages/dsl/src/schemas/script.ts`                            | `moduleScriptSchema`, `parseModuleScript`, `safeParseModuleScript` |
| `packages/dsl/src/validation/validateModuleScript.ts`           | Static robot/module validation                                     |
| `packages/dsl/src/validation/issueCodes.ts`                     | Machine-readable validation codes                                  |
| `packages/dsl/src/validation/validationTypes.ts`                | Parse/validation result types                                      |
| `packages/dsl/src/compatibility/normalizeLegacyModuleScript.ts` | EPIC-00 JSON field aliases + default version                       |
| `packages/dsl/src/formatting/prettyPrintModuleScript.ts`        | Human-readable script lines                                        |
| `packages/dsl/src/index.ts`                                     | Public exports                                                     |
| `packages/dsl/src/schemas.test.ts`                              | Schema tests (9 tests)                                             |
| `packages/dsl/src/validation.test.ts`                           | Validation rule tests (11 tests)                                   |
| `packages/dsl/src/compatibility.test.ts`                        | Legacy normalization tests (6 tests)                               |
| `packages/dsl/src/dsl.test.ts`                                  | Parse, assert, pretty-print tests (9 tests)                        |

**Dependencies:** `@modubot/domain`, `zod ^3.25.67`.

### Simulation integration — `@modubot/sim`

| Path                                                  | Purpose                                         |
| ----------------------------------------------------- | ----------------------------------------------- |
| `packages/sim/src/input/loadModuleScript.ts`          | Load/parse/validate reference script via DSL    |
| `packages/sim/src/context/simulationContextTypes.ts`  | `SimulationInput.script` = `ModuleScript`       |
| `packages/sim/src/context/createSimulationContext.ts` | Calls `assertValidModuleScript` before run      |
| `packages/sim/src/input/loadMvpMotorScript.ts`        | Deprecated aliases → new DSL loaders            |
| `packages/sim/src/input/mvpMotorScriptInput.ts`       | Deprecated interim type (re-exports DSL shapes) |

Golden reference outcome **unchanged** from EPIC-03: status **failed**, actual distance ~**2.832 m** / 10 m target.

### API — diagnostic smoke route

| Path                                | Purpose                                                   |
| ----------------------------------- | --------------------------------------------------------- |
| `apps/api/src/routes/simulation.ts` | Legacy inline script → normalize → parse → validate → sim |
| `apps/api/src/server.test.ts`       | Smoke + health + domain tests (6 tests)                   |

Smoke pipeline: `REFERENCE_DRIVE_10M_LEGACY_SCRIPT` (no `version` field) → `normalizeLegacyModuleScript` → `parseModuleScript` → `assertValidModuleScript` → `runDriveDistanceSimulation`.

### Web — DSL readiness (no execution UI)

| Path                                | Purpose                                      |
| ----------------------------------- | -------------------------------------------- |
| `apps/web/src/lib/dsl-readiness.ts` | Static readiness copy + pretty-print example |
| `apps/web/src/app/page.tsx`         | Module Command DSL panel                     |
| `apps/web/src/app/globals.css`      | Grid layout for DSL panel                    |

Web does **not** depend on `@modubot/dsl` and does **not** call DSL validation APIs.

### DevOps

| Path                        | Change                                                                     |
| --------------------------- | -------------------------------------------------------------------------- |
| `packages/sim/package.json` | `@modubot/dsl` workspace dependency                                        |
| `apps/api/package.json`     | `@modubot/dsl` workspace dependency                                        |
| `apps/api/Dockerfile`       | Build `@modubot/dsl`; copy `packages/dsl/dist` + `node_modules` at runtime |

EPIC-00 example JSON under `examples/scripts/drive-10m-initial-script.json` was **not modified**.

---

## DSL architecture

```
Unknown JSON (legacy or canonical)
        │
        ▼
normalizeLegacyModuleScript()     ← aliases: operation→op, module_id→moduleId, duration_ms→durationMs
        │                             default version: "1.0.0" when missing
        ▼
parseModuleScript() / safeParseModuleScript()   ← Zod structural parse (ModuleScript)
        │
        ▼
validateModuleScript(script, robot)             ← static robot/module rules
        │
        ├── ok: true  → ready for simulation / compiler output
        └── ok: false → ValidationIssue[] with machine-readable codes
        │
        ▼
prettyPrintModuleScript(script)                 ← human-readable hardware-facing lines (optional)
```

**Public contract:** `@modubot/dsl` owns script schemas, parse, static validation, legacy normalization, and pretty-print. Domain owns `ValidationIssue` / `ValidationResult`. Simulation consumes validated `ModuleScript`; it does not re-implement DSL rules.

**Dependency graph (runtime):**

```
packages/domain  →  zod
packages/dsl     →  @modubot/domain, zod
packages/sim     →  @modubot/domain, @modubot/dsl
apps/api         →  @modubot/domain, @modubot/dsl, @modubot/sim, @modubot/shared
apps/web         →  @modubot/domain, @modubot/shared  (no @modubot/dsl)
```

Turborepo `build` / `test` / `typecheck` use `dependsOn: ["^build"]` — domain → dsl → sim → api.

---

## Schemas implemented

All schemas use **Zod** with TypeScript types inferred via `z.infer`.

| Schema                     | Key fields / constraints                                                           |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `motorRotateCommandSchema` | `moduleId` (non-empty string), `op: "ROTATE"`, `speed` ∈ [-1, 1], `durationMs` > 0 |
| `moduleCommandSchema`      | MVP alias for `motorRotateCommandSchema` (single op today)                         |
| `moduleScriptSchema`       | `scriptId`, `robotId`, `version` (non-empty strings), `commands` (min 1)           |

### Parse helpers

| Function                        | Behavior                                                      |
| ------------------------------- | ------------------------------------------------------------- |
| `parseModuleScript(value)`      | Normalize + parse; throws `ModuleScriptParseError` on failure |
| `safeParseModuleScript(value)`  | Normalize + parse; returns `{ ok, script \| issues }`         |
| `parseModuleCommand(value)`     | Single command parse                                          |
| `safeParseModuleCommand(value)` | Safe single command parse                                     |

Parse codes (structural): `MODULE_SCRIPT_PARSE_ERROR`, `MODULE_COMMAND_PARSE_ERROR`.

---

## Validation rules

`validateModuleScript(script, robot)` is pure and deterministic — no simulation, no mutation, no external calls.

| Code                           | Rule                                                                  |
| ------------------------------ | --------------------------------------------------------------------- |
| `SCRIPT_ROBOT_MISMATCH`        | `script.robotId` must equal `robot.robotId`                           |
| `MISSING_LEFT_MOTOR_COMMAND`   | At least one command for `left_motor`                                 |
| `MISSING_RIGHT_MOTOR_COMMAND`  | At least one command for `right_motor`                                |
| `INCOMPATIBLE_MOTOR_DURATIONS` | First left/right command `durationMs` must match (MVP drive-distance) |
| `UNKNOWN_MODULE`               | `command.moduleId` must exist on robot                                |
| `UNSUPPORTED_MODULE_TYPE`      | Target module must be type `motor`                                    |
| `UNSUPPORTED_OPERATION`        | `command.op` must be in `MVP_MODULE_COMMAND_OPS` (`ROTATE` only)      |
| `INVALID_DURATION`             | `durationMs` must be > 0                                              |
| `INVALID_SPEED`                | `speed` outside [-1, 1], or exceeds module `maxSpeed`                 |

Helpers: `assertValidModuleScript()` throws `ModuleScriptValidationError` with `issues[]`.

---

## Reference script compatibility

EPIC-00 reference file `examples/scripts/drive-10m-initial-script.json`:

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

**Compatibility behavior:**

| Legacy input      | Normalization         |
| ----------------- | --------------------- |
| Missing `version` | Defaults to `"1.0.0"` |
| `operation`       | → `op`                |
| `module_id`       | → `moduleId`          |
| `duration_ms`     | → `durationMs`        |

File content unchanged; normalization happens at parse time. API smoke uses an **inlined** copy (also without `version`) so Docker runtime does not read `examples/` from disk.

Pretty-print example (from validated reference script):

```text
left_motor.rotate(speed=0.7, durationMs=14000)
right_motor.rotate(speed=0.7, durationMs=14000)
```

---

## Simulation integration

`SimulationInput.script` is now **`ModuleScript`** from `@modubot/dsl`.

```
SimulationInput (domain fixtures + ModuleScript)
        │
        ▼
createSimulationContext()  → assertValidModuleScript(script, robot)
        │
        ▼
DriveDistanceSimulationEngine.run()
        │
        ▼
(same physics / telemetry / result path as EPIC-03)
```

Primary loaders: `loadModuleScriptFromJson`, `parseAndValidateModuleScript`, `loadReferenceDrive10mModuleScript`, `loadAndValidateReferenceDrive10mModuleScript`.

Deprecated EPIC-03 interim types (`MvpMotorScriptInput`, `loadMvpMotorScriptFromJson`, etc.) remain as thin aliases for backward compatibility within `@modubot/sim` exports.

---

## API smoke integration

`GET /simulation/smoke` — diagnostic only; product simulation API deferred to EPIC-06.

Response fields (representative run):

| Field                  | Value                                       |
| ---------------------- | ------------------------------------------- |
| `diagnostic`           | `true`                                      |
| `status`               | `failed`                                    |
| `targetDistanceMeters` | `10`                                        |
| `actualDistanceMeters` | `~2.832`                                    |
| `errorMeters`          | `~-7.168`                                   |
| `toleranceMeters`      | `0.2`                                       |
| `durationMs`           | `14000`                                     |
| `telemetrySamples`     | `876`                                       |
| `reason`               | Undershoot below success band minimum 9.8 m |

Export `buildSmokeReferenceModuleScript()` for tests.

---

## Web readiness update

Training Lab shows a read-only **Module Command DSL** panel:

- Badge: `Module Command DSL: ready`
- Supported command: `ROTATE`
- Supported modules: `left_motor`, `right_motor`
- Reference script: `drive-10m-initial-script.json`
- Validation: static robot/module validation
- Read-only pretty-print block (static copy in `dsl-readiness.ts`)
- Next epic pointer: EPIC-05

Domain baseline, simulation core readiness, sample golden result, and `ApiStatus` indicator remain unchanged. No script editor, Run Simulation button, or DSL API calls from frontend.

---

## DevOps validation

### Commands run (2026-05-23)

| Command                            | Result                                       |
| ---------------------------------- | -------------------------------------------- |
| `pnpm install`                     | ✅ Done                                      |
| `pnpm --filter @modubot/dsl build` | ✅                                           |
| `pnpm --filter @modubot/dsl test`  | ✅ **35 passed** (4 files)                   |
| `pnpm --filter @modubot/sim build` | ✅                                           |
| `pnpm --filter @modubot/sim test`  | ✅ **18 passed** (2 files)                   |
| `pnpm --filter @modubot/api test`  | ✅ **6 passed**                              |
| `pnpm --filter @modubot/web build` | ✅                                           |
| `pnpm build`                       | ✅ 7 packages                                |
| `pnpm test`                        | ✅ 10 tasks                                  |
| `pnpm lint`                        | ✅ 7 packages                                |
| `pnpm typecheck`                   | ✅ 11 tasks                                  |
| `pnpm format:check`                | ✅ All matched files use Prettier code style |

### Docker Compose

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
curl http://localhost:4000/health              # HTTP 200
curl http://localhost:4000/domain/mvp          # HTTP 200
curl http://localhost:4000/simulation/smoke      # HTTP 200
```

Services running: **api** (healthy), **web**. n8n / Ollama / Postgres remain in profile `ai-lab` only. `LLM_PROVIDER=mock` unchanged.

**API Dockerfile build order:** `shared → domain → dsl → sim → api`. Runtime copies `packages/dsl/dist` and `packages/dsl/node_modules` alongside sim and domain packages.

---

## Explicitly not implemented

EPIC-04 did **not** implement:

- Mission text parser
- `MissionIntent` → `ModuleScript` compiler
- AI parser (Ollama / n8n)
- Optimizer
- Training loop
- Product simulation API (EPIC-06 routes: parse, compile, validate, simulate)
- Script editor UI
- Telemetry replay UI
- PixiJS simulation UI
- Robot constructor
- Additional module types beyond MVP motor `ROTATE` command

---

## Decisions and constraints

| Decision                                               | Rationale                                                                    |
| ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| DSL lives in `@modubot/dsl`, not `@modubot/domain`     | Keeps domain as entity contracts; DSL is compile/validate layer              |
| `ValidationResult` reused from domain                  | Single issue shape across domain + DSL + future compiler                     |
| Legacy normalization in DSL, not sim                   | One canonical entry point for EPIC-00 JSON                                   |
| Default `version: "1.0.0"` for scripts without version | EPIC-00 reference file has no version field                                  |
| Web uses static DSL copy                               | No `@modubot/dsl` in browser bundle; no validation API from frontend         |
| Reference script still **fails** sim                   | Naive 14 s @ 0.7 speed undershoots; EPIC-07 optimizer target                 |
| Deprecated `MvpMotorScript*` exports kept in sim       | Gradual migration; golden tests unchanged                                    |
| `GET /simulation/smoke` remains diagnostic             | Product API deferred to EPIC-06                                              |
| MVP ops = `["ROTATE"]` only                            | Future ops extend discriminated union without sim behavior until implemented |

Architectural constraints preserved:

- TypeScript strict mode unchanged
- CI does not require Docker, Ollama, or n8n
- `examples/` JSON files not rewritten

---

## Follow-up — EPIC-05 Parser & Compiler

### What EPIC-05 can now rely on

| Delivered in EPIC-04                   | Use in EPIC-05                           |
| -------------------------------------- | ---------------------------------------- |
| `ModuleScript` schema                  | Compiler output type                     |
| `MotorRotateCommand` schema            | Initial drive-distance script shape      |
| `validateModuleScript(script, robot)`  | Validate compiler output before sim      |
| `prettyPrintModuleScript(script)`      | Display generated scripts in UI/logs     |
| `normalizeLegacyModuleScript()`        | Accept EPIC-00 JSON during migration     |
| `parseModuleScript()`                  | Structural gate for any JSON input       |
| `SimulationInput.script: ModuleScript` | End-to-end run after compile             |
| Reference script + golden outcome      | Regression baseline for compiler changes |

### EPIC-05 should implement

1. **Rule-based parser** for natural-language mission text (e.g. “drive 10 meters”) with `LLM_PROVIDER=mock` default.
2. **Compiler** from `DriveDistanceMissionIntent` → `ModuleScript` (initial script generation using DSL types).
3. Wire parse → compile → `validateModuleScript` → simulation in API (product routes land in EPIC-06, but compiler logic starts here).
4. Keep n8n/Ollama optional (EPIC-11); mock/rule-based path remains default.

### Open issues / notes for EPIC-05

- Compiler must produce scripts that pass `validateModuleScript` for `simple_car_v1` — include both motor commands with matching durations.
- Initial compiler output will likely **fail** simulation distance (same as reference script) until EPIC-07 tuning — that is expected MVP behavior.
- Decide where parsed `MissionIntent` lives in API request/response shapes (EPIC-05/06 boundary).
- Web can later import `@modubot/dsl` for live pretty-print, or keep static copy until EPIC-08 runtime UI.

---

## Related documents

- [EPIC-02.md](./EPIC-02.md) — domain contracts DSL validates against
- [epic-03-simulation-core.md](./epic-03-simulation-core.md) — simulation engine DSL now feeds
- [development-plan.md](../development-plan.md) — epic roadmap
- [architecture.md](../architecture.md) — pipeline overview
- [examples/scripts/drive-10m-initial-script.json](../../examples/scripts/drive-10m-initial-script.json) — reference script (unchanged)
