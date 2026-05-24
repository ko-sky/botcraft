# EPIC-05 — Parser & Compiler

> **Status:** DONE  
> **Streams:** A (architecture) · B (parser) · C (compiler) · D (orchestration) · E (sim integration) · F (API smoke) · G (web readiness) · H (DevOps/Docker) · I (docs)

## Goal

Deliver a deterministic **rule-based mission parser and compiler** in `@modubot/compiler` that converts natural-language mission text into `MissionIntent`, compiles `DriveDistanceMissionIntent` into a validated `ModuleScript`, and proves end-to-end execution via simulation smoke — without product API routes, runtime UI, AI, or training.

---

## Streams completed

| Stream | Focus                                               | Status |
| ------ | --------------------------------------------------- | ------ |
| **A**  | Compiler package architecture (`packages/compiler`) | DONE   |
| **B**  | Rule-based mission text parser (EN/RU)              | DONE   |
| **C**  | Drive-distance compiler → `ModuleScript`            | DONE   |
| **D**  | `parseAndCompileMission()` orchestration            | DONE   |
| **E**  | Sim integration — compiled script executable        | DONE   |
| **F**  | API diagnostic `GET /compiler/smoke`                | DONE   |
| **G**  | Frontend parser/compiler readiness panel            | DONE   |
| **H**  | Monorepo build/test/CI/Docker wiring                | DONE   |
| **I**  | Completion report (this document)                   | DONE   |

Recommended execution order: A → B → C → D → E → (F ∥ G ∥ H) → I.

---

## Delivered artifacts

### Package — `@modubot/compiler`

| Path                                                            | Purpose                                |
| --------------------------------------------------------------- | -------------------------------------- |
| `packages/compiler/src/parser/parseMissionText.ts`              | Rule-based `parseMissionText()`        |
| `packages/compiler/src/compiler/compileDriveDistance.ts`        | Naive drive-distance script generation |
| `packages/compiler/src/compiler/compileMissionIntent.ts`        | Intent → script + DSL validation       |
| `packages/compiler/src/compiler/compileStrategy.ts`             | Strategy id constant                   |
| `packages/compiler/src/pipeline/parseAndCompileMission.ts`      | End-to-end orchestration               |
| `packages/compiler/src/types/compilerTypes.ts`                  | Result types, issues, notes, phases    |
| `packages/compiler/src/constants.ts`                            | Baseline compile parameters            |
| `packages/compiler/src/index.ts`                                | Public exports                         |
| `packages/compiler/src/parser/parseMissionText.test.ts`         | Parser tests (11 tests)                |
| `packages/compiler/src/compiler/compileMissionIntent.test.ts`   | Compiler tests (6 tests)               |
| `packages/compiler/src/pipeline/parseAndCompileMission.test.ts` | Orchestration tests (4 tests)          |
| `packages/compiler/src/compiler.test.ts`                        | Pipeline smoke tests (2 tests)         |

**Dependencies:** `@modubot/domain`, `@modubot/dsl` only (runtime). No `@modubot/sim`, API, web, AI.

### Simulation integration

| Path                                            | Purpose                                                  |
| ----------------------------------------------- | -------------------------------------------------------- |
| `packages/sim/src/compiler-integration.test.ts` | Compiled script → `runDriveDistanceSimulation` (3 tests) |
| `packages/sim/package.json`                     | `@modubot/compiler` devDependency + turbo test dependsOn |

### API — diagnostic route

| Path                              | Purpose                                         |
| --------------------------------- | ----------------------------------------------- |
| `apps/api/src/routes/compiler.ts` | `runCompilerSmoke()`, `GET /compiler/smoke`     |
| `apps/api/src/server.ts`          | Registers compiler routes                       |
| `apps/api/src/server.test.ts`     | Compiler + existing smoke tests (9 tests total) |

Fixed text only: `"drive 10 meters"`. No arbitrary user input.

### Web — parser/compiler readiness (no execution UI)

| Path                                     | Purpose                         |
| ---------------------------------------- | ------------------------------- |
| `apps/web/src/lib/compiler-readiness.ts` | Static readiness copy + example |
| `apps/web/src/app/page.tsx`              | Parser & Compiler panel         |
| `apps/web/src/app/globals.css`           | Grid layout for compiler panel  |

Web does **not** depend on `@modubot/compiler` and does **not** call compiler APIs.

### Domain constant

| Path                               | Change                                   |
| ---------------------------------- | ---------------------------------------- |
| `packages/domain/src/constants.ts` | `DEFAULT_MISSION_TOLERANCE_METERS = 0.2` |

### DevOps

| Path                    | Change                                   |
| ----------------------- | ---------------------------------------- |
| `apps/api/package.json` | `@modubot/compiler` workspace dependency |
| `apps/api/Dockerfile`   | Build + copy `@modubot/compiler`         |

---

## Parser architecture

```
mission text (string)
        │
        ▼
normalize whitespace
        │
        ▼
try EN/RU drive-distance regex patterns
        │
        ├── extract distance (positive number)
        ├── normalize units (m, meters, метр, …)
        ├── infer direction (default: forward)
        └── apply DEFAULT_MISSION_TOLERANCE_METERS from domain
        │
        ▼
missionIntentSchema.safeParse()  →  MissionParseResult
```

**Public entry:** `parseMissionText(text)` → `{ ok, intent, sourceText }` or `{ ok: false, issues[] }`.

Parser is **deterministic**, **rule-based**, and does **not** call LLM, n8n, or Ollama.

---

## Supported mission text patterns

| Language | Examples                                                                     |
| -------- | ---------------------------------------------------------------------------- |
| EN       | `drive 10 meters`, `drive forward 10m`, `go 2.5m`, `drive backward 5 meters` |
| RU       | `проедь 10 метров`, `проедь вперед 10м`, `проедь назад 5 метров`             |

**Verbs:** `drive`, `go`, `проедь`  
**Units:** `meter(s)`, `metre(s)`, `m`, `метр`, `метра`, `метров`, `м` (with or without space: `10m`, `10м`)  
**Direction:** `forward` / `backward` / `вперед` / `назад` — explicit only; default `forward`  
**Tolerance:** `0.2 m` from `DEFAULT_MISSION_TOLERANCE_METERS` when omitted

### Parse error codes

| Code                  | When                                               |
| --------------------- | -------------------------------------------------- |
| `EMPTY_INPUT`         | Empty or whitespace-only text                      |
| `NO_DISTANCE_FOUND`   | Mission verb present but no valid distance+unit    |
| `INVALID_DISTANCE`    | Distance ≤ 0                                       |
| `AMBIGUOUS_COMMAND`   | Conflicting directions or multiple interpretations |
| `UNSUPPORTED_MISSION` | No recognized MVP pattern                          |
| `SCHEMA_REJECTED`     | Zod rejected parsed intent                         |

---

## Compiler architecture

```
DriveDistanceMissionIntent + RobotDefinition
        │
        ▼
compileDriveDistanceMission()
        │  equal left/right ROTATE commands
        │  shared durationMs, shared speed magnitude
        │  backward → negative speed
        │
        ▼
validateModuleScript(script, robot)   ← @modubot/dsl
        │
        ├── ok → MissionCompileResult { script, validationResult, notes, strategy }
        └── fail → structured issues (VALIDATION_FAILED:*)
```

**Public entries:**

| Function                                       | Purpose                           |
| ---------------------------------------------- | --------------------------------- |
| `compileMissionIntent(intent, robot)`          | Intent → validated `ModuleScript` |
| `compileDriveDistanceMission(intent, robot)`   | Low-level drive-distance compile  |
| `parseAndCompileMission(text, robot, config?)` | Full orchestration                |

---

## Generated ModuleScript strategy

**Strategy id:** `drive_distance_equal_motors_v1`

For `DriveDistanceMissionIntent`:

1. Emit **equal** `ROTATE` on `left_motor` and `right_motor` (straight line)
2. **Same** `durationMs` on both motors
3. **Speed:** `+0.7` forward, `-0.7` backward (`REFERENCE_MOTOR_SPEED`)
4. **Duration:** linear scale from EPIC-00 baseline — `(distanceMeters / 10) × 14000 ms`
5. **scriptId:** `compiled_drive_{distance}m_{fwd|bwd}`; **version:** `1.0.0`

Example for drive 10 m forward:

```text
left_motor.rotate(speed=0.7, durationMs=14000)
right_motor.rotate(speed=0.7, durationMs=14000)
```

Compiler does **not** tune for simulation success. Compiled script **undershoots** the 10 m target (~2.832 m) — expected until EPIC-07 optimizer.

---

## Validation behavior

Compiler always calls `validateModuleScript(script, robot)` from `@modubot/dsl` after generation.

**Orchestration result (`parseAndCompileMission`):**

| Outcome             | Fields                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| `status: "success"` | `sourceText`, `intent`, `script`, `prettyScript`, `validationResult: { ok: true }`, `notes`, `strategy` |
| `status: "failed"`  | `phase: "parse" \| "compile" \| "validate"`, `issues`, optional partial `intent`/`script`               |

`prettyScript` uses `prettyPrintModuleCommand()` per command line from `@modubot/dsl`.

---

## Simulation smoke with compiled script

Integration test in `@modubot/sim` (not inside compiler):

```
parseAndCompileMission("drive 10 meters", simpleCarV1)
  → runDriveDistanceSimulation(...)
  → SimulationResult (Zod-validated)
```

| Field                  | Compiled-script outcome |
| ---------------------- | ----------------------- |
| `status`               | **failed** (undershoot) |
| `targetDistanceMeters` | 10                      |
| `actualDistanceMeters` | ~**2.832**              |
| `durationMs`           | 14 000                  |
| `telemetrySamples`     | 876                     |

Same golden outcome as EPIC-00 reference script — compiler baseline matches reference parameters for 10 m.

---

## API diagnostic integration

### `GET /compiler/smoke`

Fixed pipeline — no request body, no query parameters for mission text.

```json
{
  "diagnostic": true,
  "sourceText": "drive 10 meters",
  "parseStatus": "success",
  "missionType": "drive_distance",
  "scriptValidation": "ok",
  "prettyScript": [
    "left_motor.rotate(speed=0.7, durationMs=14000)",
    "right_motor.rotate(speed=0.7, durationMs=14000)"
  ],
  "simulation": {
    "diagnostic": true,
    "status": "failed",
    "actualDistanceMeters": 2.8324599364765253,
    "reason": "Undershoot: ..."
  }
}
```

Existing routes unchanged: `GET /health`, `GET /domain/mvp`, `GET /simulation/smoke`.

---

## Web readiness update

Training Lab shows read-only **Parser & Compiler** panel:

- Badge: `Parser & Compiler: ready`
- Package: `@modubot/compiler`
- Supported input, parser output, compiler output, validation
- Static example: input → intent summary → compiled script lines
- Next epic: EPIC-06

Domain baseline, Simulation Core, Module Command DSL, Sample Result, and `ApiStatus` remain visible.

---

## DevOps validation

### Dependency graph (runtime)

```
packages/domain   →  zod
packages/dsl      →  @modubot/domain, zod
packages/compiler →  @modubot/domain, @modubot/dsl
packages/sim      →  @modubot/domain, @modubot/dsl
apps/api          →  @modubot/domain, @modubot/dsl, @modubot/sim, @modubot/compiler, @modubot/shared
apps/web          →  @modubot/domain, @modubot/shared  (no @modubot/compiler)
```

Turborepo `dependsOn: ["^build"]` — domain → dsl → compiler → sim → api.

### Commands run (2026-05-23)

| Command                                 | Result                                          |
| --------------------------------------- | ----------------------------------------------- |
| `pnpm install`                          | ✅ Done                                         |
| `pnpm --filter @modubot/compiler build` | ✅                                              |
| `pnpm --filter @modubot/compiler test`  | ✅ **23 passed** (4 files)                      |
| `pnpm --filter @modubot/dsl test`       | ✅ **35 passed**                                |
| `pnpm --filter @modubot/sim test`       | ✅ **21 passed** (incl. 3 compiler-integration) |
| `pnpm --filter @modubot/api test`       | ✅ **9 passed**                                 |
| `pnpm --filter @modubot/web build`      | ✅                                              |
| `pnpm build`                            | ✅ 8 packages                                   |
| `pnpm test`                             | ✅ 12 tasks                                     |
| `pnpm lint`                             | ✅ 8 packages                                   |
| `pnpm typecheck`                        | ✅ 13 tasks                                     |
| `pnpm format:check`                     | ✅ All matched files use Prettier code style    |

### Docker Compose

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
curl http://localhost:4000/health              # HTTP 200
curl http://localhost:4000/domain/mvp          # HTTP 200
curl http://localhost:4000/simulation/smoke    # HTTP 200
curl http://localhost:4000/compiler/smoke      # HTTP 200
```

Services: **api** (healthy), **web**. n8n / Ollama / Postgres in profile `ai-lab` only. `LLM_PROVIDER=mock` unchanged.

---

## Explicitly not implemented

EPIC-05 did **not** implement:

- Product parser API (`POST /mission/parse`)
- Product compiler API (`POST /script/compile`)
- Product simulation runner API (`POST /simulation/run`)
- Training loop
- Optimizer
- AI parser
- Ollama / n8n parser mode
- Runtime mission input UI
- Run Simulation button
- Script editor
- Telemetry replay UI
- PixiJS simulation UI
- Robot constructor
- Arbitrary user input on diagnostic routes

---

## Decisions and constraints

| Decision                                            | Rationale                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------- |
| `@modubot/compiler` separate from `@modubot/dsl`    | DSL owns script schema/validation; compiler owns text→intent→script |
| Rule-based parser only                              | Deterministic MVP; AI deferred to EPIC-11                           |
| Baseline compile from EPIC-00 reference             | Naive script is optimizer starting point (EPIC-07)                  |
| Compiled script **fails** distance target           | Expected — compiler does not tune for sim success                   |
| `parseAndCompileMission` returns `phase` on failure | Clear handoff debugging for EPIC-06 product API                     |
| Sim integration test in `@modubot/sim`              | Compiler must not depend on sim                                     |
| Web uses static compiler copy                       | No `@modubot/compiler` in browser bundle                            |
| `GET /compiler/smoke` fixed text only               | Diagnostic proof; product routes in EPIC-06                         |
| EN + RU parser patterns                             | Basic locale support without AI                                     |

Architectural constraints preserved:

- TypeScript strict mode unchanged
- CI does not require Docker, Ollama, or n8n
- `@modubot/compiler` does not depend on `@modubot/sim`

---

## Follow-up — EPIC-06 Simulation Runner API

> **Delivered:** EPIC-06 is **DONE** — see [EPIC-06.md](./EPIC-06.md) (Streams A–G). Items below are the historical handoff from EPIC-05 completion.

### What EPIC-06 can now rely on

| Delivered in EPIC-05                        | Use in EPIC-06                                  |
| ------------------------------------------- | ----------------------------------------------- |
| `parseMissionText(text)`                    | Product parse route implementation              |
| `compileMissionIntent(intent, robot)`       | Product compile route implementation            |
| `parseAndCompileMission(text, robot)`       | Consolidated or chained product flow            |
| Validated `ModuleScript` output             | Simulation runner input                         |
| `validateModuleScript` integration          | Pre-sim gate (already in compiler)              |
| `prettyScript` / `prettyPrintModuleCommand` | API + web display of generated scripts          |
| Sim integration proof                       | Compiled scripts execute deterministically      |
| `GET /compiler/smoke`                       | Reference diagnostic pattern for product routes |

### EPIC-06 should implement

Product Fastify routes, e.g.:

- `POST /mission/parse` — accept mission text, return `MissionIntent` + parse diagnostics
- `POST /script/compile` — accept `MissionIntent` + robot, return `ModuleScript` + notes
- `POST /simulation/run` — accept validated script + domain fixtures, return `SimulationResult` + telemetry

Or a consolidated endpoint if architecture prefers single pipeline call.

Wire web Training Lab to product API (runtime UI remains largely EPIC-08).

### Open issues / notes for EPIC-06

- Decide request/response shapes and error mapping from `ParseAndCompilePhase` / `CompilerIssue`
- Compiled baseline will still **fail** distance until EPIC-07 — product API should return honest `SimulationResult.status`
- Web may later import `@modubot/compiler` for live pretty-print, or call API only
- Keep diagnostic smokes (`/simulation/smoke`, `/compiler/smoke`) alongside product routes

---

## Related documents

- [epic-04-module-command-dsl.md](./epic-04-module-command-dsl.md) — DSL contracts compiler consumes
- [epic-03-simulation-core.md](./epic-03-simulation-core.md) — simulation engine compiler output feeds
- [development-plan.md](../development-plan.md) — epic roadmap
- [architecture.md](../architecture.md) — parse → compile → validate → simulate pipeline
