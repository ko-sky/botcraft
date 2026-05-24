# EPIC-07.5 Stream C — Module Capability Boundary Audit

> **Stream C** · MVP assumption inventory before EPIC-08 · Last updated: 2026-05-24  
> **Status:** Stream C complete (documentation only — no schema/runtime refactor)

## Purpose

Identify where the codebase is **hardcoded for the two-motor `simple_car_v1` MVP**, classify each assumption, and list **migration points** for a module-aware instruction update system (EPIC-08+).

This audit does **not** generalize DSL, add module types, or change compiler/sim output. It informs **Stream D** (training patch abstraction) and later epics.

**Related:** [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) · Stream B compatibility layer in `packages/training/src/instruction/`

---

## Classification Legend

| Tag         | Meaning                                                                            | Action                                                       |
| ----------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **MVP**     | Safe MVP constraint — intentional for EPIC-04/07; keep until product scope expands | Document; do not remove prematurely                          |
| **MIGRATE** | Migration candidate — must generalize for multi-module / module-aware AI           | Plan refactor behind capability graph or strategy interfaces |
| **SAFETY**  | Hard safety rule — must **never** be bypassed by AI, compiler, or controller       | Preserve in validator/runtime gates always                   |
| **UI**      | UI/copy assumption — easy to update without changing execution                     | Stream F or ad-hoc copy pass                                 |

---

## Executive Summary

| Layer               | Generic enough today                                              | MVP-specific / hardcoded                                        | Primary migration owner                   |
| ------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------- |
| `@modubot/domain`   | Robot module union, physics, validation types                     | Motor IDs enum; single mission type                             | Domain + capability metadata (EPIC-08+)   |
| `@modubot/dsl`      | Per-command moduleId, speed/duration bounds, unknown-module check | left/right required, equal duration, ROTATE-only, motor-only    | DSL validator profiles (Stream D+)        |
| `@modubot/compiler` | Strategy id + notes pattern; post-compile validation              | `compileDriveDistance` emits fixed two-motor script             | Mission strategy registry                 |
| `@modubot/sim`      | Fixed-step integrator, telemetry schema, battery lookup by type   | Differential drive on `left_motor`/`right_motor` only           | Module execution adapters per type        |
| `@modubot/training` | Loop DI, scoring, best-run, instruction adapters (Stream B)       | Drive-distance metrics, duration-only patch, synchronized scale | Pluggable patch strategies (Stream D)     |
| `apps/api`          | Product error model, Zod contracts, training loop orchestration   | Single `robotId` literal, drive-distance pipeline wiring        | Optional strategy/robot params (Stream E) |
| `apps/web`          | API-only boundary, script diff by moduleId                        | Motor/duration copy, `.rotate()` pretty-print                   | Stream F UX migration                     |

**Key insight:** Generic patterns already exist (`moduleId`, `RobotDefinition.modules`, `validateModuleScript`, instruction candidate wrappers). **MVP shortcuts cluster in drive-distance vertical slice** — validator symmetry rules, compiler output shape, sim motorControl, training patch strategy.

---

## @modubot/domain

| Location                                     | Assumption                                           | Tag         | Notes                                                                                                |
| -------------------------------------------- | ---------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `schemas/robot.ts` — `motorModuleIdSchema`   | Only `"left_motor" \| "right_motor"`                 | **MIGRATE** | Prevents declaring other motor IDs in schema; fixture still conceptually extensible via union growth |
| `schemas/robot.ts` — `robotModuleSchema`     | Union: motor, battery, chassis                       | **MVP**     | Chassis exists in schema but unused in `simple_car_v1`                                               |
| `schemas/mission.ts` — `missionIntentSchema` | Only `drive_distance`                                | **MVP**     | Single mission variant by design                                                                     |
| `fixtures/simpleCar.ts`                      | Fixed `simple_car_v1` modules + drive 10m world      | **MVP**     | Reference fixture; not a runtime lock                                                                |
| `schemas/simulation.ts` — telemetry          | Distance, battery, pose — no per-module observations | **MIGRATE** | Closed-loop needs `ModuleObservation` (future)                                                       |
| Validation issue / result types              | Robot-agnostic structured errors                     | **SAFETY**  | Reuse for all patch sources                                                                          |
| `ROBOT_ID_SIMPLE_CAR_V1` constant            | Single product robot id                              | **MVP**     | API defaults; not a sim lock                                                                         |

**Safety rules to keep:** module references must exist on robot; typed module discriminant (`motor`, `battery`, …).

**Generalize later:** `motorModuleIdSchema` → string id + capability metadata; mission intent union; observation types on `SimulationResult`.

---

## @modubot/dsl

| Location                                      | Assumption                                           | Tag         | Notes                                                                         |
| --------------------------------------------- | ---------------------------------------------------- | ----------- | ----------------------------------------------------------------------------- |
| `constants.ts` — `MVP_MODULE_COMMAND_OPS`     | `["ROTATE"]` only                                    | **MVP**     | Explicitly documented as extendable                                           |
| `schemas/commands.ts` — `moduleCommandSchema` | Alias of `motorRotateCommandSchema` only             | **MIGRATE** | Comment promises discriminated union on `op`                                  |
| `validation/validateModuleScript.ts` L34–62   | Requires `left_motor` + `right_motor` commands       | **MIGRATE** | **Strongest MVP lock** — not required for safety, only for straight-drive MVP |
| `validation/validateModuleScript.ts` L56–61   | Equal `durationMs` on left/right                     | **MIGRATE** | Enables turning later; heuristic patch assumes symmetry today                 |
| `validation/validateModuleScript.ts` L77–84   | Commands must target `module.type === "motor"`       | **MVP**     | Correct for current script format; generalize when non-motor ops exist        |
| `validation/validateModuleScript.ts` L66–74   | Unknown `moduleId` rejected                          | **SAFETY**  | **Never bypass** — core module-aware gate                                     |
| `validation/validateModuleScript.ts` L94–114  | `durationMs > 0`, speed in `[-1,1]` and `≤ maxSpeed` | **SAFETY**  | Physical constraint enforcement                                               |
| `validation/validateModuleScript.ts` L26–31   | `script.robotId === robot.robotId`                   | **SAFETY**  | Prevents cross-robot script execution                                         |
| `validation/issueCodes.ts`                    | MVP-specific codes (`MISSING_LEFT_MOTOR_COMMAND`, …) | **MIGRATE** | Codes tied to two-motor rules; rename when validator profiles exist           |
| Parse / pretty-print                          | Generic per-command formatting                       | **MVP**     | Uses `.rotate()` naming for ROTATE op                                         |

**What is already generic:** command list structure, per-index validation paths, `findRobotModule(robot, moduleId)`.

**Stream D / EPIC-08 implication:** patch strategies must produce scripts that pass **current** validator until DSL profiles split (e.g. `drive_distance_v1` profile vs future `manipulator_v1`).

---

## @modubot/compiler

| Location                              | Assumption                                                       | Tag         | Notes                                                    |
| ------------------------------------- | ---------------------------------------------------------------- | ----------- | -------------------------------------------------------- |
| `compileDriveDistance.ts` L54–64      | Hardcoded `left_motor` / `right_motor` ROTATE                    | **MIGRATE** | Naive straight-drive compile                             |
| `compileDriveDistance.ts`             | Equal speed both motors; duration linear scale from 10m baseline | **MVP**     | Documented naive estimate                                |
| `compileMissionIntent.ts`             | Dispatches only `drive_distance`                                 | **MVP**     | Extensible `if type` pattern                             |
| Post-compile `validateModuleScript()` | Always runs DSL gate                                             | **SAFETY**  | Compiler must not skip validation                        |
| `parseMissionText.ts`                 | EN/RU drive-distance regex only                                  | **MVP**     | No module awareness needed at parse layer                |
| `compileStrategy.ts`                  | Strategy id metadata                                             | **MIGRATE** | Good hook for multi-strategy registry (Stream D pattern) |

**Generalize later:** compile strategies keyed by mission type + robot capability graph (which modules participate).

**Must stay strict:** compiled output always validated before return; no LLM in compiler.

---

## @modubot/sim

| Location                                    | Assumption                                             | Tag         | Notes                                          |
| ------------------------------------------- | ------------------------------------------------------ | ----------- | ---------------------------------------------- |
| `physics/motorControl.ts`                   | `getMotorModule(robot, "left_motor" \| "right_motor")` | **MIGRATE** | Typed literal module ids                       |
| `physics/motorControl.ts` L39–44            | Script must include both motor commands                | **MIGRATE** | Mirrors DSL MVP rules                          |
| `physics/motorControl.ts`                   | Differential drive kinematics from two wheel speeds    | **MVP**     | Correct physics model for car                  |
| `physics/simulateDriveDistance.ts`          | Car state, distance along X                            | **MVP**     | Mission-specific sim entry                     |
| `engine/runSimulation.ts`                   | `DriveDistanceSimulationEngine` only                   | **MIGRATE** | Single engine implementation                   |
| `context/createSimulationContext.ts` L25–27 | Rejects non-`drive_distance` missions                  | **MVP**     | Mission guard                                  |
| `context/createSimulationContext.ts` L29    | `assertValidModuleScript` before run                   | **SAFETY**  | Sim never runs unvalidated script              |
| `context/createSimulationContext.ts` L6–16  | Battery module required by type lookup                 | **SAFETY**  | Energy model needs battery module              |
| Legacy `MvpMotorScriptInput` paths          | EPIC-03 interim naming                                 | **MIGRATE** | Cleanup when sim input fully on `ModuleScript` |

**Generalize later:** module execution scheduler (which commands active at `timeMs` per module type); mission-specific sim engines behind interface.

**Must stay strict:** validated `ModuleScript` + matching `robotId` before integration; deterministic fixed timestep.

---

## @modubot/training

| Location                                                    | Assumption                                                  | Tag         | Notes                                                             |
| ----------------------------------------------------------- | ----------------------------------------------------------- | ----------- | ----------------------------------------------------------------- |
| `patching/patchModuleScript.ts`                             | Single strategy: drive-distance duration from metrics       | **MIGRATE** | **Stream D target** — extract to `HeuristicDurationPatchStrategy` |
| `patching/applyDurationPatch.ts`                            | Scales all `ROTATE` commands uniformly (sync left/right)    | **MIGRATE** | Preserves DSL equal-duration rule                                 |
| `patching/computeDurationScale.ts`                          | Uses distance deviation (drive_distance scoring)            | **MIGRATE** | Mission-specific reward signal                                    |
| `patching/constants.ts`                                     | `drive_distance_duration_v1` strategy id                    | **MVP**     | Named strategy; good for registry                                 |
| `schemas/patch.ts`                                          | `scriptPatchAxisSchema`: durationMs \| speed (speed unused) | **MIGRATE** | Axis enum ready; EPIC-07 uses duration only                       |
| `scoring/*`                                                 | Distance error, mission success for drive_distance          | **MIGRATE** | Scoring functions mission-specific                                |
| `loop/runTrainingLoop.ts`                                   | Calls `patchModuleScriptFromMetrics` directly               | **MIGRATE** | Stream D: inject patch strategy                                   |
| `instruction/*` (Stream B)                                  | Maps legacy types to instruction terminology                | **MVP**     | Additive; no motor assumptions in schemas                         |
| `instruction/adapters.ts` — `resolveInstructionPatchSource` | Defaults unknown strategy to `heuristic_optimizer`          | **MIGRATE** | Tighten when multiple sources exist                               |

**Already generic:** training loop stop reasons, `TrainingRun` per iteration, `selectBestRun`, DSL validate after patch, instruction session view.

**Stream D scope (explicit):** introduce `PatchStrategy` interface; register `drive_distance_duration_v1`; keep default = current heuristic.

---

## apps/api

| Location                                               | Assumption                                                     | Tag         | Notes                                                   |
| ------------------------------------------------------ | -------------------------------------------------------------- | ----------- | ------------------------------------------------------- |
| `contracts/productApi.ts` — `PRODUCT_DEFAULT_ROBOT_ID` | Only `simple_car_v1` in request schemas                        | **MVP**     | `z.literal` on robotId                                  |
| `contracts/trainingApi.ts`                             | Same robot literal; response uses `bestScript`, `ModuleScript` | **MVP**     | Backward compatible; Stream E may add `instructionView` |
| `handlers/trainingRun.ts`                              | parse → compile → `runTrainingLoop` with sim adapter           | **MVP**     | Pipeline wired to drive-distance                        |
| Product routes                                         | No `patchStrategy` or controller selector                      | **MIGRATE** | EPIC-08 adds optional strategy param                    |
| Error / success envelope                               | Robot-agnostic                                                 | **SAFETY**  | Stable API contract                                     |
| Diagnostic smokes                                      | Assert motor pretty-print strings                              | **UI**      | Test fixtures reflect MVP                               |

**Must stay strict:** all training patches go through `@modubot/dsl` validate inside training package; web never imports `@modubot/training`.

---

## apps/web

| Location                                         | Assumption                                         | Tag        | Notes                                  |
| ------------------------------------------------ | -------------------------------------------------- | ---------- | -------------------------------------- |
| `lib/script-diff.ts` — `prettyPrintModuleScript` | `{moduleId}.rotate(...)` format                    | **UI**     | Assumes ROTATE op label                |
| `lib/dsl-readiness.ts`                           | `supportedModules: ["left_motor", "right_motor"]`  | **UI**     | Readiness panel only                   |
| `lib/compiler-readiness.ts`                      | Example left/right rotate lines                    | **UI**     |                                        |
| `TrainingResultsPanel.tsx`                       | Copy: "patched motor duration", "Best Script"      | **UI**     | Stream F → instruction-oriented labels |
| `MissionRuntimeLab.tsx`                          | "drive-distance command", training loop copy       | **UI**     |                                        |
| `training-api.ts`                                | Types mirror API `bestScript`, `TrainingRunRecord` | **MVP**    | Field names legacy; no motor logic     |
| ESLint boundary                                  | Blocks `@modubot/training`, `sim`, `dsl` in web    | **SAFETY** | Execution boundary                     |

**Easy wins (Stream F):** rename panels to "Best instruction" / "Instruction diff" without API changes; readiness lists from API metadata later.

---

## Cross-Cutting: Two-Motor Assumptions Checklist

Hardcoded **left_motor + right_motor + equal duration + ROTATE** appears in:

1. **DSL validator** — required commands + duration match (**MIGRATE**)
2. **Compiler** — emits both motors (**MIGRATE**)
3. **Sim motorControl** — reads both by id (**MIGRATE**)
4. **Training patch** — scales all ROTATE uniformly (**MIGRATE**)
5. **Domain motorModuleIdSchema** — enum of two ids (**MIGRATE**)
6. **Tests & fixtures** — pervasive but not runtime (**MVP** / test debt)

Hardcoded **drive_distance only** appears in:

1. Domain mission schema (**MVP**)
2. Compiler dispatch (**MVP**)
3. Sim context + engine (**MVP**)
4. Parser regex (**MVP**)
5. Training metrics/scoring (**MIGRATE** when multi-mission)

---

## What Must Stay Strict (Never Bypass)

| Rule                               | Where enforced                    | Why                              |
| ---------------------------------- | --------------------------------- | -------------------------------- |
| Unknown module rejected            | DSL `validateModuleScript`        | AI cannot target absent hardware |
| Op must be allowed for module type | DSL validator                     | Capability safety                |
| Speed/duration bounds              | DSL validator                     | Physical limits                  |
| Script robotId matches robot       | DSL validator                     | Correct hardware profile         |
| Validate before simulate           | sim context, training loop        | DSL as safety gate               |
| Validate after every patch         | `patchModuleScriptFromMetrics`    | Patches cannot skip gate         |
| API/web execution boundary         | ESLint, handlers                  | Single source of truth           |
| No direct AI execution             | Architecture (EPIC-07.5 Stream A) | Controller proposes patches only |

---

## Migration Priority (for Stream D and EPIC-08)

| Priority | Item                                                                                                        | Stream / Epic                                 |
| -------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| P0       | Extract **patch strategy interface**; register duration heuristic as default                                | **Stream D**                                  |
| P0       | Keep DSL validator unchanged until profiles exist; strategies must emit valid MVP scripts                   | Stream D                                      |
| P1       | Split **DSL validation profiles** (`drive_distance_v1` vs future) — relax left/right when turning supported | EPIC-08+                                      |
| P1       | **Capability view** derived from `RobotDefinition.modules` (actuation / constraints)                        | Stream C follow-up code in domain or training |
| P2       | Compiler strategy registry by mission + robot capabilities                                                  | Post EPIC-08                                  |
| P2       | Sim **module executor** abstraction (motors first, sensors later)                                           | EPIC-10+                                      |
| P3       | Domain `motorModuleIdSchema` → generic string ids                                                           | When second robot defined                     |
| P3       | API optional `instructionView`, `patchStrategy` query param                                                 | Stream E / EPIC-08                            |
| P3       | Web instruction-oriented copy                                                                               | Stream F                                      |

---

## Explicitly Out of Scope (Stream C)

- Generalizing all Zod schemas
- Adding camera / sensor / manipulator modules or sim behavior
- Changing compiler output or physics
- Implementing AI controller or Python service
- Breaking existing tests or `/training/run` contract

---

## Follow-up — Stream D (Training Patch Abstraction)

Stream D should implement:

1. **`PatchStrategy` interface** in `@modubot/training` — input: script, metrics, robot, config; output: `ModuleScriptPatchResult`
2. **Register** `DriveDistanceDurationPatchStrategy` wrapping current `patchModuleScriptFromMetrics` logic
3. **`runTrainingLoop`** accepts strategy (default = duration heuristic) — no behavior change when default
4. Wire **capability guard** at strategy boundary: reject patches for modules not on `robot.modules` (prepare for module-aware EPIC-08)
5. Unit tests: default strategy reproduces EPIC-07 duration patch golden behavior

**Acceptance hint:** `pnpm --filter @modubot/training test` unchanged outcomes for integration test; new tests for strategy registry.

---

## Related Documents

- [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) — migration principles, streams A–H
- [domain-model.md](./domain-model.md) — entity map + Stream B compatibility layer
- [reports/EPIC-07.md](./reports/EPIC-07.md) — frozen training behavior
- [reports/epic-04-module-command-dsl.md](./reports/epic-04-module-command-dsl.md) — DSL MVP rules origin
