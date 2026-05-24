# EPIC-07.5 — Module-Aware Migration Prep

> **Status:** DONE  
> **Streams:** A (migration notes) · B (instruction layer) · C (capability audit) · D (patch abstraction) · E (API compatibility) · F (web copy) · G (regression safety) · H (final QA & docs)

## Goal

Prepare ModuBot AI for **EPIC-08 (Module-Aware Local AI Controller)** without rewriting or breaking the working **EPIC-07** heuristic training loop.

EPIC-07.5 adds a **compatibility layer and instruction-oriented terminology** so the product can evolve from duration-only patching toward module-aware instruction updates while `ModuleScript` remains the executable artifact for `simple_car_v1`.

**Migration principle:** do not rewrite EPIC-07 — add framing, pluggable patch strategies, additive API fields, and regression guards.

---

## Streams completed

| Stream | Focus                                                   | Status |
| ------ | ------------------------------------------------------- | ------ |
| **A**  | Architecture migration notes                            | DONE   |
| **B**  | Instruction terminology & compatibility layer           | DONE   |
| **C**  | Module capability boundary audit                        | DONE   |
| **D**  | Training patch abstraction (`InstructionPatchStrategy`) | DONE   |
| **E**  | API response compatibility (`/training/run`)            | DONE   |
| **F**  | Web copy / UX migration                                 | DONE   |
| **G**  | DevOps / regression safety                              | DONE   |
| **H**  | Final QA, docs & completion report (this file)          | DONE   |

Recommended execution order: A → (B ∥ C) → D → E → F → G → H.

---

## What changed

### Documentation (Stream A + C)

| Path                                                                                                                      | Purpose                                                  |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [architecture-migration-epic-07.5.md](../architecture-migration-epic-07.5.md)                                             | Migration principles, terminology bridge, stream tracker |
| [module-capability-audit-epic-07.5.md](../module-capability-audit-epic-07.5.md)                                           | MVP / MIGRATE / SAFETY / UI classification by layer      |
| [architecture.md](../architecture.md), [ai-architecture.md](../ai-architecture.md), [domain-model.md](../domain-model.md) | Instruction system vision aligned with migration         |

### Instruction compatibility layer (Stream B)

| Path                                                 | Purpose                                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| `packages/training/src/instruction/schemas.ts`       | `InstructionCandidate`, `InstructionPatch`, `InstructionSessionView`, … |
| `packages/training/src/instruction/adapters.ts`      | Map `ModuleScript` ↔ instruction views; `buildInstructionSessionView()` |
| `packages/training/src/instruction/adapters.test.ts` | Adapter unit tests                                                      |

### Patch abstraction (Stream D)

| Path                                                                            | Purpose                                                            |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `packages/training/src/patching/strategy/types.ts`                              | `InstructionPatchStrategy`, context                                |
| `packages/training/src/patching/strategy/driveDistanceDurationPatchStrategy.ts` | EPIC-07 heuristic as motor instruction patch                       |
| `packages/training/src/patching/buildPatchResult.ts`                            | `instructionPatch` metadata on patch results                       |
| `packages/training/src/loop/runTrainingLoop.ts`                                 | `patchStrategy.proposePatch()`; tracks `appliedInstructionPatches` |

Duration patch is now modeled as a **bounded motor instruction patch** (source: `heuristic_optimizer`, rationale: undershoot/overshoot).

### API compatibility (Stream E)

Additive fields on `POST /training/run` (legacy keys unchanged):

| Field                       | Purpose                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `trainingStrategy`          | Patch strategy id, description, `patchSource` (distinct from compile `strategy`) |
| `instructionView`           | Session view: initial candidate, versions, best-known instruction                |
| `appliedInstructionPatches` | Patches applied between runs                                                     |
| `lastInstructionPatch`      | Convenience pointer                                                              |
| `localAi`                   | Placeholder `{ enabled: false, available: false, reason: "not_implemented" }`    |

### Web copy (Stream F)

| Path                                               | Change                                                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `apps/web/src/components/TrainingResultsPanel.tsx` | Best Instruction, Instruction Patch, patch source badge, API rationale in run history |
| `apps/web/src/lib/script-diff.ts`                  | `formatPatchSource`, `resolveRunInstructionUpdateReason`                              |
| `apps/web/src/app/page.tsx`                        | Platform readiness — instruction update pipeline                                      |

### Regression safety (Stream G)

| Path                                           | Purpose                                                                           |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `apps/api/src/regression/epic07Anchor.ts`      | Frozen EPIC-07 numeric anchors                                                    |
| `apps/api/src/regression/epic07Anchor.test.ts` | Mission + training + smoke regression tests                                       |
| `infra/docker-smoke.sh`                        | Extended checks: 2 runs, 2.832 m, heuristic patch, ~49427 ms, localAi placeholder |

---

## What did not change

| Area                         | Unchanged behavior                                                             |
| ---------------------------- | ------------------------------------------------------------------------------ |
| EPIC-07 training loop        | simulate → score → patch → validate → repeat; same stop reasons                |
| Heuristic patch              | Duration-only proportional scale on both motors; default strategy              |
| `POST /mission/run`          | Single-run pipeline; baseline undershoot ~2.832 m                              |
| Legacy API fields            | `bestScript`, `runs`, `bestRun`, `improvementSummary`, compile `strategy`      |
| Scoring / physics / compiler | No tuning or rewrites                                                          |
| Docker baseline              | Default compose = **web + api** only; `ai-lab` profile optional                |
| CI                           | pnpm lint/test/build — **no Docker, Ollama, n8n, Postgres, PyTorch, API keys** |

---

## EPIC-07 behavior preserved (regression anchor)

Frozen contract verified in CI and Docker smoke:

| Metric                         | Anchor                                   |
| ------------------------------ | ---------------------------------------- |
| `POST /mission/run` actual     | ≈ **2.832 m** (failed undershoot)        |
| `POST /training/run` runs      | **2** (baseline + one patch)             |
| Initial actual                 | ≈ **2.832 m**                            |
| Best actual                    | ≈ **9.999 m** (inside ±0.2 m band)       |
| Patched `durationMs`           | **49 427** (both motors; from 14 000 ms) |
| `stopReason`                   | **`success`**                            |
| `trainingStrategy.patchSource` | **`heuristic_optimizer`**                |

---

## New architecture terminology

| EPIC-07 (legacy)               | EPIC-07.5+ (evolving)                                             |
| ------------------------------ | ----------------------------------------------------------------- |
| `ModuleScript`                 | **Instruction candidate** (MVP candidate _is_ a validated script) |
| `ScriptPatch` / patch result   | **Instruction patch** (module-scoped bounded change)              |
| `TrainingRun` + `bestRun`      | **Versioned instruction candidate** / **best known instruction**  |
| `patchModuleScriptFromMetrics` | **Instruction patch strategy** (pluggable)                        |
| `runTrainingLoop()`            | **Instruction update loop** (same loop, strategies injectable)    |
| Static validator               | **DSL safety gate** (mandatory before every sim after patch)      |

**Instruction update principle:** optimizers and future AI controllers propose **bounded instruction patches** — never raw unvalidated scripts. Backend applies patch → DSL validate → simulate → score → select best known instruction.

---

## Module-aware migration audit summary (Stream C)

Strongest **MVP locks** (intentional until scope expands):

- DSL requires `left_motor` + `right_motor` with matching `durationMs`
- Compiler `compileDriveDistance` emits fixed two-motor script
- Sim `motorControl` — differential drive on those motor IDs only
- Training sync-scales durations (duration-only heuristic)

**SAFETY gates (never bypass):** unknown module rejection, speed/duration bounds, validate-before-sim, script `robotId` match.

**Already generic:** per-`moduleId` commands, `RobotDefinition.modules`, instruction adapters, pluggable `InstructionPatchStrategy`.

Full inventory: [module-capability-audit-epic-07.5.md](../module-capability-audit-epic-07.5.md).

---

## Validation commands (actual results — Stream H)

```bash
pnpm install --frozen-lockfile   # OK
pnpm build                       # OK — 8 packages + Next.js
pnpm test                        # OK — @modubot/training: 43; @modubot/api: 50 (incl. epic07Anchor)
pnpm lint                        # OK — 8 packages
pnpm typecheck                   # OK — 14 tasks
pnpm format:check                # OK
pnpm docker:smoke                # OK — 13 checks (requires compose up)
```

### Docker Compose

```bash
docker compose -f infra/docker-compose.local.yml up --build -d
docker compose -f infra/docker-compose.local.yml config --services
# → api, web  (n8n, postgres, ollama only with --profile ai-lab)
```

**Result:** `modubot-ai-local-api-1` **healthy** `:4000`, `modubot-ai-local-web-1` **running** `:3000`, web HTTP **200**.

---

## Explicitly not implemented

EPIC-07.5 did **not** implement:

- EPIC-08 Local AI Controller / PyTorch / PPO
- `local_ai` patch strategy (placeholder only in API)
- Python `services/controller/`
- Ollama / n8n integration changes
- New robot modules or mission types
- Speed patching or multi-head policy
- Instruction Plan runtime (EPIC-11)
- Run persistence / database
- OpenAPI generation
- DSL validator profile split (audit only)

---

## Definition of Done — EPIC-07.5

- [x] Architecture docs explain module-aware instruction updates
- [x] Current `ModuleScript` remains supported
- [x] Instruction-oriented terminology introduced
- [x] MVP hardcodes audited
- [x] Patch engine prepared for instruction patches (strategy abstraction)
- [x] `/training/run` backward compatible (additive fields)
- [x] Web copy prepared for instruction update language
- [x] No AI service added
- [x] No PyTorch added
- [x] Docker / root checks pass
- [x] EPIC-07.5 completion report created
- [x] EPIC-08 handoff documented

---

## Handoff — EPIC-08 Module-Aware Local AI Controller

EPIC-08 should implement a **Module-Aware Local AI Controller** as an **optional** patch strategy alongside the EPIC-07 heuristic.

| Principle                     | Requirement                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| **Optional AI**               | `local_ai` strategy enabled only by explicit config; heuristic remains **baseline default** |
| **Bounded patches**           | AI proposes `InstructionPatch` (module-scoped parameter deltas) — not arbitrary scripts     |
| **Backend owns apply**        | API / `@modubot/training` merges patch → **DSL validate** → simulate → score                |
| **Simulation proves outcome** | Best-run selection from sim results, not model self-report                                  |
| **No direct execution**       | AI service does not call sim, dsl, or motor ticks directly                                  |

### What EPIC-08 can rely on

| Delivered in EPIC-07.5               | Use in EPIC-08                                                        |
| ------------------------------------ | --------------------------------------------------------------------- |
| `InstructionPatchStrategy`           | Register `ai_controller` strategy with `patchSource: "ai_controller"` |
| `buildModuleScriptPatchResult()`     | Same metadata shape for AI patches                                    |
| `instructionView` / session adapters | Controller input context (modules, versions, telemetry summary)       |
| `localAi` API placeholder            | Extend when controller is wired                                       |
| EPIC-07 regression anchors           | Heuristic path must keep passing after AI lands                       |
| Module capability audit              | Scope controller outputs to validated module commands                 |

### EPIC-08 starting point

1. Python/PyTorch service under `services/controller/` (optional compose service — not in default profile)
2. HTTP boundary: robot modules + current candidate + telemetry → proposed `InstructionPatch`
3. Wire into `runTrainingLoop({ patchStrategy: aiControllerStrategy })` behind feature flag
4. Keep `POST /training/run` default = heuristic; document opt-in for AI-assisted sessions
5. First policy head: **Motor Duration** (extend architecture for future heads later)

---

## Related documents

- [EPIC-07.md](./EPIC-07.md) — frozen Level A heuristic training
- [architecture-migration-epic-07.5.md](../architecture-migration-epic-07.5.md) — stream notes
- [module-capability-audit-epic-07.5.md](../module-capability-audit-epic-07.5.md) — MVP inventory
- [ai-architecture.md](../ai-architecture.md) — Level A / B / C
- [development-plan.md](../development-plan.md) — roadmap
