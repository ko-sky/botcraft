# ModuBot AI — MVP Scope

> **EPIC-00.1** · Product baseline · Last updated: 2026-05-23

## Overview

ModuBot AI is a browser-based robotics-control simulator. The first MVP delivers a single vertical slice: a fixed two-wheel car receives a natural-language command, compiles it into per-motor commands, runs the script in simulation, collects telemetry, scores the result, and prepares for iterative script optimization.

The MVP proves the core architectural idea: **AI and natural-language parsing do not control the robot directly**. They only help produce a structured `MissionIntent` (LLM layer) or tune validated script parameters (trainable controller). Everything downstream runs through strict types, a compiler, a module command DSL, static validation, a deterministic simulation runtime, and telemetry.

Two-layer AI (planned): **engineering LLM** (Ollama — parse, explain, rationale) + **trainable controller** (PyTorch — weight updates from simulation). See [ai-architecture.md](./ai-architecture.md).

## First Demo Scenario

**User command:** `"Drive 10 meters"` (or `"Проедь 10 метров"`)

**Expected flow:**

1. Parse the command into a `MissionIntent` (`drive_distance`, forward, 10 m, ±0.2 m tolerance).
2. Compile the intent into a `ModuleScript` with `ROTATE` commands for `left_motor` and `right_motor`.
3. Validate the script statically (module existence, supported ops, speed/duration bounds).
4. Run the script in a 2D top-down simulation.
5. Collect telemetry: position, velocity, distance travelled, battery, elapsed time.
6. Score the run and determine whether the car reached 10 m within tolerance.
7. _(Planned, not implemented in EPIC-00)_ Run multiple simulations and improve the script via an optimizer.

**Success criteria:** `actualDistanceMeters` is between 9.8 m and 10.2 m.

## In Scope

| Area                        | Description                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------- |
| **Fixed robot**             | Simple two-wheel car (`simple_car_v1`) with `left_motor`, `right_motor`, and `battery` |
| **Mission type**            | `drive_distance` only                                                                  |
| **Command input**           | Natural-language-like text: `"Drive 10 meters"` / `"Проедь 10 метров"`                 |
| **MissionIntent schema**    | Structured intent with type, direction, distance, tolerance                            |
| **Per-module motor script** | `ModuleScript` with `ROTATE` commands per motor                                        |
| **Static validation**       | Pre-simulation checks on modules, ops, speed, duration                                 |
| **Simple simulation model** | 2D top-down, deterministic, flat world, no obstacles                                   |
| **Telemetry collection**    | Time, position, heading, velocity, battery, distance travelled                         |
| **Scoring**                 | Pass/fail against target distance and tolerance                                        |
| **Training loop**           | EPIC-07 heuristic optimizer first; EPIC-08 PyTorch policy; EPIC-09 LLM critic          |
| **Local AI lab (baseline)** | Docker-first architecture; Ollama + n8n as engineering assist, not direct control      |

## Out of Scope

The following are explicitly **not** part of MVP-0:

- Robot constructor or configurable chassis
- Multiple robot parts beyond the fixed car
- Legs, manipulators, grippers
- Camera or other sensors
- Obstacles, terrain, or map editor
- Advanced physics (full rigid-body, suspension, slip models)
- Full-scale cloud LLM dependency _(local Ollama is in scope for EPIC-09)_
- Autonomous agent that bypasses validator/compiler
- Generated executable JavaScript as robot control
- Production deployment or cloud infrastructure
- Full Docker stack implementation (documented as skeleton only in EPIC-00)

## Architectural Constraints (MVP)

1. **Parser → Intent only.** The mission parser (LLM or rule-based) outputs `MissionIntent`. It never emits motor commands or simulation code.
2. **Compiler → Script only.** The compiler maps intent + robot definition to a validated `ModuleScript`.
3. **Backend is source of truth.** Validation, simulation, scoring, and optimizer logic live in the ModuBot API—not in n8n, not in the browser, not in the LLM.
4. **Untrusted AI output.** All LLM and n8n responses are validated with schemas before use.
5. **Deterministic simulation.** Same script + same config → same result.
6. **Two AI layers, two jobs.** LLM parses and explains; PyTorch controller learns parameters. Neither bypasses validation.

## MVP Deliverables by Epic

| Epic     | Deliverable                                           |
| -------- | ----------------------------------------------------- |
| EPIC-00  | Documentation, examples, infra skeleton _(this epic)_ |
| EPIC-01+ | Monorepo, domain packages, simulation, API, UI        |

See [development-plan.md](./development-plan.md) for the full roadmap.

## Related Documents

- [ai-architecture.md](./ai-architecture.md) — two-layer AI decision
- [architecture.md](./architecture.md) — system pipeline
- [domain-model.md](./domain-model.md) — core entities
- [simulation-assumptions.md](./simulation-assumptions.md) — physics and success rules
- [ui-wireframe.md](./ui-wireframe.md) — Training Lab UI
- [devops-architecture.md](./devops-architecture.md) — Docker-first local lab
- [development-plan.md](./development-plan.md) — full epic roadmap
