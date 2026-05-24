# EPIC-07.5 — Architecture Migration Notes

> **Stream A–H** · Module-aware migration prep before EPIC-08 · Last updated: 2026-05-24  
> **Status:** DONE — see [reports/EPIC-07.5.md](./reports/EPIC-07.5.md)

## Purpose

Prepare ModuBot AI for **EPIC-08 (Local AI Controller)** without breaking the working **EPIC-07** training loop.

EPIC-07 proved a deterministic pipeline: parse → compile → simulate → patch motor `durationMs` → re-simulate → select best run. That behavior is **frozen as the default path** until explicitly superseded by configuration — not by removing code.

EPIC-07.5 introduces **architectural framing and a compatibility layer** (Streams B–H) so the project evolves from a duration-only heuristic into a **module-aware instruction update system** while `ModuleScript` remains the executable artifact for the current robot.

---

## Current State _(EPIC-07 contract — must keep working)_

| Capability         | Owner                      | Notes                                                   |
| ------------------ | -------------------------- | ------------------------------------------------------- |
| Single mission run | `POST /mission/run`        | Baseline compile; honest undershoot (~2.83 m / 10 m)    |
| Training loop      | `POST /training/run`       | Multi-run session; no neural weights                    |
| Patch engine       | `@modubot/training`        | **Duration-only** proportional scale on both motors     |
| Executable format  | `ModuleScript`             | Validated by `@modubot/dsl`; consumed by `@modubot/sim` |
| Best selection     | `selectBestRun()`          | In-memory session; no DB persistence                    |
| Web flows          | Run mission · Run training | API-only execution boundary                             |

**Regression anchor:** `"drive 10 meters"` via `/training/run` → typically **2 runs**, `durationMs` 14 000 → ~49 420, target reached.

Explicitly **not** in EPIC-07 (and unchanged until later streams/epics): speed patching, PyTorch controller, Ollama, n8n critique, run persistence, formal Instruction Plan runtime.

See [reports/EPIC-07.md](./reports/EPIC-07.md).

---

## Migration Principle

```
Do not rewrite EPIC-07.
Add a compatibility layer and new terminology.
```

| Layer              | Role                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| **Legacy path**    | `ModuleScript` + duration `ScriptPatch` + heuristic strategy — **default, always available**    |
| **Migration path** | Instruction-oriented names, module-aware patch strategies, versioned **instruction candidates** |
| **Physical MVP**   | May still serialize and execute `ModuleScript` until Instruction Plan runtime lands (EPIC-11)   |

New concepts are **additive**. EPIC-08 plugs in as an **optional patch strategy** behind the same backend gates — not a replacement for heuristic training.

---

## Terminology Bridge

Architecture-level mapping (implementation detail in Stream B):

| EPIC-07 (today)                | EPIC-07.5+ / EPIC-08 (evolving)     | Relationship                                                      |
| ------------------------------ | ----------------------------------- | ----------------------------------------------------------------- |
| `ModuleScript`                 | **Instruction candidate**           | MVP candidate _is_ a validated `ModuleScript`                     |
| `ScriptPatch` / patch result   | **Instruction patch**               | Bounded module-scoped change proposal                             |
| `TrainingRun` + `bestRun`      | **Versioned instruction candidate** | Per-run script versions; best = winning candidate                 |
| `patchModuleScriptFromMetrics` | **Module-aware patch strategy**     | One strategy; heuristic duration for `drive_distance`             |
| `runTrainingLoop()`            | **Instruction update loop**         | Same loop; strategies become pluggable                            |
| Static validator               | **DSL safety gate**                 | Unchanged — all candidates pass here before sim                   |
| —                              | **Instruction plan**                | Future: multi-segment, multi-module; not required for EPIC-08 MVP |
| —                              | **Module capabilities**             | Declarative actuation / observation / constraints per module      |
| —                              | **Observations**                    | Future closed-loop input; optional in EPIC-08 controller boundary |

**ModuleScript vs Instruction Plan:** `ModuleScript` is the **current executable instruction format** — flat parallel motor commands. **Instruction Plan** is the **future versioned plan** (segments, history, lifecycle). EPIC-07.5 does not require migrating execution off `ModuleScript`; it names the direction so EPIC-08 does not hard-code “two motors + duration only” in API boundaries.

---

## Architectural Principles _(EPIC-08 must obey)_

These are responsibility boundaries, not schema details.

### 1. AI does not execute robot commands

No LLM, PyTorch policy, or n8n workflow may drive simulation ticks or motor outputs directly. All control flows through compiled/ patched instructions validated by the DSL.

### 2. AI proposes bounded instruction updates

Controllers and optimizers output **patches** (parameter deltas, future: module-scoped actions) — never full arbitrary scripts without validation.

### 3. Backend applies updates safely

The API / `@modubot/training` owns: merge patch → validate → simulate → score → record run. External services (Python controller, Ollama) are **advisors**, not executors.

### 4. DSL validation remains the safety gate

`@modubot/dsl` parse + validate runs **before every simulation** after any patch. Failed validation → reject patch, do not simulate. This gate is non-negotiable for EPIC-08.

### 5. Simulation proves outcome

Reward, success/fail, and best-run selection use simulation results — not model self-report.

### 6. Robot executes only validated instructions

Simulation runtime (and future hardware runtime) consumes **validated `ModuleScript`** (or future validated plan segments mapped to module commands).

### 7. Heuristic training remains the default

EPIC-08 adds a **local AI patch strategy** alongside the EPIC-07 heuristic. With AI disabled (`LLM_PROVIDER=mock`, no controller service, or explicit `strategy: heuristic`), `/training/run` behavior matches EPIC-07.

---

## Layer Responsibilities _(migration target)_

```
┌──────────────────────────────────────────────────────────────┐
│  Mission: Parser → Compiler → initial instruction candidate   │
├──────────────────────────────────────────────────────────────┤
│  Instruction update loop (@modubot/training)                    │
│    · pluggable patch strategies (heuristic | ai_controller)   │
│    · module capability checks (Stream C+)                       │
│    · versioned candidates per run                               │
├──────────────────────────────────────────────────────────────┤
│  DSL safety gate (@modubot/dsl validate) — always              │
├──────────────────────────────────────────────────────────────┤
│  Simulation (@modubot/sim) — proof                             │
├──────────────────────────────────────────────────────────────┤
│  Optional: AI controller service (EPIC-08) — patch proposals only │
└──────────────────────────────────────────────────────────────┘
```

**AI-ready controller boundary (EPIC-08):** HTTP/gRPC service that accepts robot module context + current candidate + telemetry summary (+ optional observations) and returns a **proposed instruction patch**. It does not call sim or dsl directly; the API/training package applies and validates.

---

## Why EPIC-07.5 Before EPIC-08

| Risk if skipped                           | Mitigation in 07.5                                                    |
| ----------------------------------------- | --------------------------------------------------------------------- |
| EPIC-08 built as “smarter duration tuner” | Terminology + strategy abstraction → module-aware instruction updates |
| Heuristic loop broken or duplicated       | Explicit regression contract; heuristic as default strategy           |
| Controller bypasses validator             | Document DSL as mandatory gate; controller boundary = patch in only   |
| `ModuleScript` discarded too early        | Instruction candidate wraps existing format; Plan is future           |
| No path to cameras / manipulators         | Module capabilities + patch strategies scoped by module type          |

---

## EPIC-07.5 Streams

| Stream | Focus                                          | Type                                                                                      |
| ------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **A**  | Architecture migration notes _(this document)_ | Docs                                                                                      |
| **B**  | Instruction terminology & compatibility layer  | **DONE** — `packages/training/src/instruction/`                                           |
| **C**  | Module capability boundary audit               | **DONE** — [module-capability-audit-epic-07.5.md](./module-capability-audit-epic-07.5.md) |
| **D**  | Training patch abstraction                     | **DONE** — `packages/training/src/patching/strategy/`                                     |
| **E**  | API response compatibility                     | **DONE** — additive `/training/run` fields                                                |
| **F**  | Web copy / UX migration                        | **DONE** — instruction-oriented labels in web UI                                          |
| **G**  | DevOps / regression safety                     | **DONE** — EPIC-07 anchor tests + docker smoke                                            |
| **H**  | Final QA, docs & completion report             | **DONE** — [reports/EPIC-07.5.md](./reports/EPIC-07.5.md)                                 |

Stream A does **not** implement code. Streams B–G add the compatibility layer without removing EPIC-07 paths.

---

## Follow-up — Stream B _(DONE)_

Implemented in `packages/training/src/instruction/`:

- Schemas: `InstructionCandidate`, `InstructionPatch`, `InstructionVersion`, `BestKnownInstruction`, `InstructionSessionView`
- Adapters: wrap/unwrap `ModuleScript`; map patch results and training runs
- Tests: `instruction/adapters.test.ts`
- API `/training/run` unchanged; Stream E may expose optional `instructionView`

---

## Follow-up — Stream C _(DONE)_

Audit document: [module-capability-audit-epic-07.5.md](./module-capability-audit-epic-07.5.md)

Key findings:

- **Strongest MVP locks:** DSL requires `left_motor` + `right_motor` + matching durations; sim `motorControl` mirrors this; compiler emits fixed pair; training sync-scales durations.
- **Already generic:** per-`moduleId` commands, `RobotDefinition.modules`, unknown-module rejection, post-patch DSL validation, instruction compatibility layer (Stream B).
- **Safety vs shortcut:** unknown module / speed bounds / validate-before-sim = **SAFETY**; symmetric two-motor rules = **MIGRATE** when turning or multi-module plans land.

---

## Follow-up — Stream D _(DONE)_

Implemented in `packages/training/src/patching/`:

- **`InstructionPatchStrategy`** — pluggable patch proposal boundary (`proposePatch(context)` → `ModuleScriptPatchResult | null`)
- **`driveDistanceDurationPatchStrategy`** — EPIC-07 duration heuristic as a motor instruction patch (source: `heuristic_optimizer`, rationale: undershoot/overshoot)
- **`buildModuleScriptPatchResult()`** — assembles patch metadata: `patchSource`, `instructionPatch` (moduleId, commandIndex, field, before/after), `patchedScript` as resulting candidate
- **`runTrainingLoop`** — uses `patchStrategy ?? defaultInstructionPatchStrategy`; loop logic unchanged
- **Backward compatibility:** `/training/run` response shape unchanged; existing `ScriptPatch` + UI diff still work; duration patch remains the only implemented type

Tests: `patching/strategy/driveDistanceDurationPatchStrategy.test.ts`, updated `runTrainingLoop.test.ts`.

---

## Follow-up — Stream E _(DONE)_

Additive fields on `POST /training/run` response (backward compatible):

| Field                       | Purpose                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| `trainingStrategy`          | Patch strategy id, description, `patchSource` — distinct from compile `strategy`            |
| `instructionView`           | `InstructionSessionView` — initial candidate, versions, best-known instruction              |
| `appliedInstructionPatches` | Instruction patches applied between runs                                                    |
| `lastInstructionPatch`      | Convenience pointer to final applied patch                                                  |
| `localAi`                   | Placeholder `{ enabled: false, available: false, reason: "not_implemented" }` until EPIC-08 |

Legacy fields unchanged: `bestScript`, `runs`, `bestRun`, `improvementSummary`, compile `strategy`.

---

## Follow-up — Stream F _(DONE)_

Web UI copy migrated in `apps/web/`:

- Training Summary — instruction update narrative + patch source badge
- Run History — «Instruction update reason» column uses API `appliedInstructionPatches` rationale
- Best Instruction panel (ModuleScript / best script compatible)
- Instruction Patch panel (script diff view preserved)
- Platform readiness — instruction update pipeline note

Legacy controls unchanged: Run mission, Run training, Distance snapshot, error panels.

---

## Follow-up — Stream G _(DONE)_

Regression guard for EPIC-07 vertical slice after migration prep:

| Check                    | Location                                                          |
| ------------------------ | ----------------------------------------------------------------- |
| EPIC-07 anchor constants | `apps/api/src/regression/epic07Anchor.ts`                         |
| API regression tests     | `apps/api/src/regression/epic07Anchor.test.ts`                    |
| Docker smoke (web + api) | `infra/docker-smoke.sh` + `pnpm docker:smoke`                     |
| CI (no Docker)           | `.github/workflows/ci.yml` — lint, typecheck, test, build, format |

**Frozen anchors:** initial actual ≈ 2.832 m → 2 runs → patched duration 49 427 ms → best actual ≈ 9.999 m → `stopReason: success` → `patchSource: heuristic_optimizer`.

**Compose baseline unchanged:** default `docker compose up` = **api + web** only; `ai-lab` profile optional (n8n, Postgres, Ollama).

---

## Follow-up — Stream H _(DONE)_

Completion report: [reports/EPIC-07.5.md](./reports/EPIC-07.5.md)

Final validation: all root quality gates + `pnpm docker:smoke` passed. EPIC-07 regression anchor intact. EPIC-08 handoff documented.

---

## Related Documents

- [architecture.md](./architecture.md) — system pipeline and instruction system vision
- [ai-architecture.md](./ai-architecture.md) — Level A/B/C; EPIC-08 optional strategy
- [domain-model.md](./domain-model.md) — entities (Stream B extends with schemas)
- [development-plan.md](./development-plan.md) — EPIC-07.5 roadmap entry
- [reports/EPIC-07.md](./reports/EPIC-07.md) — frozen Level A behavior
