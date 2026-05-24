# ModuBot AI — MVP Scope

> **EPIC-00.1** · Product baseline · Last updated: 2026-05-24

## Overview

ModuBot AI is a system of **updatable instructions for a modular robot**. The browser-based Training Lab delivers the first vertical slice: a fixed two-wheel car receives a natural-language command, compiles it into per-motor commands, runs the instruction in simulation, collects telemetry, scores the result, and iterates via instruction patches.

The two-motor car is the **first educational case**, not the architectural ceiling. The domain model, validator, and AI controller contracts are designed to extend to cameras, sensors, manipulators, and other modules without changing the core principle:

**AI proposes instruction patches → backend validates → simulation proves → robot executes only validated instructions.**

Two-layer AI: **Level A heuristic optimizer (EPIC-07 — DONE)** + **trainable controller (EPIC-08 — planned)** + **engineering LLM (EPIC-09 — planned)**. See [ai-architecture.md](./ai-architecture.md).

## First Demo Scenario

**User command:** `"Drive 10 meters"` (or `"Проедь 10 метров"`)

**Expected flow:**

1. Parse the command into a `MissionIntent` (`drive_distance`, forward, 10 m, ±0.2 m tolerance).
2. Compile the intent into a `ModuleScript` (initial instruction) with `ROTATE` commands for `left_motor` and `right_motor`.
3. Validate the script statically (module existence, supported ops, speed/duration bounds).
4. Run the script in a 2D top-down simulation (open-loop — no mid-run feedback).
5. Collect telemetry: position, velocity, distance travelled, battery, elapsed time.
6. Score the run and determine whether the car reached 10 m within tolerance.
7. **(EPIC-07 — DONE)** `POST /training/run` — multi-run duration patches, run history, best script selection. Typical: baseline ~2.83 m → patched ~10 m in **2 runs**.

**Success criteria:** `actualDistanceMeters` is between 9.8 m and 10.2 m (achieved via training loop; single `/mission/run` still shows baseline undershoot by design).

## In Scope

| Area                         | Description                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| **Fixed robot (first case)** | Simple two-wheel car (`simple_car_v1`) with `left_motor`, `right_motor`, and `battery`      |
| **Modular architecture**     | Per-module commands, capability-aware validation; ready for future module types             |
| **Mission type**             | `drive_distance` only                                                                       |
| **Command input**            | Natural-language-like text: `"Drive 10 meters"` / `"Проедь 10 метров"`                      |
| **MissionIntent schema**     | Structured intent with type, direction, distance, tolerance                                 |
| **Per-module instruction**   | `ModuleScript` with `ROTATE` commands per motor (first Instruction Plan format)             |
| **Instruction patches**      | **EPIC-07 DONE:** duration `ScriptPatch`; EPIC-08: learned / speed patches                  |
| **Training loop (Level A)**  | **EPIC-07 DONE:** `POST /training/run`, `@modubot/training`, web training UI                |
| **Static validation**        | Pre-simulation checks on modules, ops, speed, duration                                      |
| **Simple simulation model**  | 2D top-down, deterministic, flat world, no obstacles; **open-loop**                         |
| **Telemetry collection**     | Time, position, heading, velocity, battery, distance travelled                              |
| **Scoring**                  | Pass/fail against target distance and tolerance; tier-based training score (EPIC-07)        |
| **Local AI lab (baseline)**  | Docker-first architecture; Ollama + n8n as engineering assist (EPIC-09), not direct control |

## Out of Scope

The following are explicitly **not** part of MVP-0 implementation (architecture must **not block** them later):

- Robot constructor or configurable chassis
- Multiple robot parts beyond the fixed car _(schemas extend; UI does not)_
- Legs, manipulators, grippers _(capability model documented; not simulated)_
- Camera or other sensors _(observation contracts reserved)_
- **Closed-loop** mid-run instruction updates _(open-loop only; EPIC-08 contracts ready)_
- **EPIC-08+** PyTorch policy, speed patching, multi-head controller
- **EPIC-09+** Ollama / n8n engineering critic
- Obstacles, terrain, or map editor
- Run history **persistence** _(in-memory session only in EPIC-07; DB in EPIC-11)_
- Advanced physics (full rigid-body, suspension, slip models)
- Autonomous agent that bypasses validator/compiler
- Generated executable JavaScript as robot control
- Production deployment or cloud infrastructure
- Full Instruction Runtime lifecycle layer _(partial in EPIC-07; formal in EPIC-11)_

## Architectural Constraints (MVP)

1. **Parser → Intent only.** The mission parser (LLM or rule-based) outputs `MissionIntent`. It never emits motor commands or simulation code.
2. **Compiler → Initial instruction only.** The compiler maps intent + robot definition to a validated `ModuleScript` (v1).
3. **AI → Patch only.** Optimizer and controller propose patches, not direct execution or arbitrary code.
4. **Backend is source of truth.** Validation, simulation, scoring, patch application, and training sessions live in the ModuBot API—not in n8n, not in the browser, not in the LLM.
5. **Untrusted AI output.** All LLM and n8n responses are validated with schemas before use.
6. **Deterministic simulation.** Same script + same config → same result.
7. **Two AI layers, two jobs.** LLM parses and explains; PyTorch controller proposes patches (EPIC-08). EPIC-07 heuristic proves the pipeline without weights.
8. **Module-aware.** Patches target only installed modules and allowed fields for each module type.

## MVP Deliverables by Epic

| Epic       | Deliverable                                |
| ---------- | ------------------------------------------ |
| EPIC-00    | Documentation, examples, infra skeleton    |
| EPIC-01–07 | Monorepo through training loop — **DONE**  |
| EPIC-08+   | Local AI controller, LLM critic, UI polish |

See [development-plan.md](./development-plan.md) and [reports/EPIC-07.md](./reports/EPIC-07.md).

## Related Documents

- [architecture.md](./architecture.md) — instruction-centric system architecture
- [ai-architecture.md](./ai-architecture.md) — patches, module-aware controller, multi-head policy
- [domain-model.md](./domain-model.md) — InstructionPlan, ScriptPatch, capabilities
- [reports/EPIC-07.md](./reports/EPIC-07.md) — training loop completion report
- [simulation-assumptions.md](./simulation-assumptions.md) — physics and success rules
- [ui-wireframe.md](./ui-wireframe.md) — Training Lab UI
- [devops-architecture.md](./devops-architecture.md) — Docker-first local lab
- [development-plan.md](./development-plan.md) — full epic roadmap
