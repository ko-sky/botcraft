# ModuBot AI — MVP Scope

> **EPIC-00.1** · Product baseline · Last updated: 2026-05-24

## Overview

**ModuBot AI MVP:** a simple modular robot in a 2D world learns to reach a user-selected target point. The system runs multiple training attempts, updates validated per-module instructions, visualizes trajectories, and exposes why each instruction patch was applied.

The two-motor car (`simple_car_v1`) is the **first educational case**, not the architectural ceiling. The domain model, validator, and AI controller contracts extend to future modules without changing the core principle:

**AI proposes instruction patches → backend validates → simulation proves → robot executes only validated instructions.**

**Learning maturity (current):**

| Level | Description                                   | Status                                     |
| ----- | --------------------------------------------- | ------------------------------------------ |
| **A** | Heuristic training loop (EPIC-07)             | **DONE**                                   |
| **B** | Optional local trainable controller (EPIC-08) | **DONE**                                   |
| **C** | LLM engineering critic (Ollama / n8n)         | **Post-MVP** — not required for visual MVP |

The MVP demonstrates learning through **repeated simulation attempts and validated instruction patches**, not through chat-like LLM reasoning. See [ai-architecture.md](./ai-architecture.md).

## Nearest MVP Demo Scenario

**User goal:** place a target point on a 2D map and run mission/training until the robot reaches it (within tolerance).

**Expected flow:**

1. View or choose a simple robot assembly (`simple_car_v1`).
2. Set start pose and **target point** on a 2D map.
3. Compile `reach_point_2d` intent → initial `ModuleScript` per motor.
4. Launch **Run** (current policy) or **Train** (multi-attempt learning) — EPIC-10 product mode; interim text `drive_distance` API still supported.
5. Each attempt: simulate → score → propose instruction patch → validate → re-simulate.
6. UI renders all attempt trajectories:
   - **Selected attempt** = thick solid line
   - **Other attempts** = dashed lines
   - **Best known** = clearly marked (★)
7. Click any attempt → details panel: result, per-module instructions, patch reason, telemetry, observations placeholder.

**Interim baseline (EPIC-07 — still supported):** `"Drive 10 meters"` / `"Проедь 10 метров"` via `drive_distance` and `POST /training/run` — typical success in **2 runs** (baseline ~2.83 m → patched ~10 m). EPIC-09 finalizes the self-learning loop; 2D target missions land in EPIC-10.

## In Scope

| Area                              | Description                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| **Fixed robot assembly view**     | Simple two-wheel car (`simple_car_v1`); summary panel, not a constructor                    |
| **2D map**                        | Top-down world with start pose and user-placed target point                                 |
| **Mission / training launch**     | **Run** (inference) and **Train** (learning) — EPIC-10; legacy mission/training API interim |
| **Multiple training attempts**    | Same map, same target; session = overall training run                                       |
| **Trajectory rendering**          | Path per attempt from simulation telemetry                                                  |
| **Selected / best known attempt** | Thick line for selection; dashed for others; best known marked                              |
| **Per-attempt details panel**     | Result, score/status, distance to target, instructions per module                           |
| **Patch reason / provenance**     | Why each instruction patch was applied (AI controller; internal safety recovery when shown) |
| **Telemetry summary**             | Per-attempt metrics from simulation                                                         |
| **Observations placeholder**      | Empty/future-ready field for sensors (EPIC-13 hooks)                                        |
| **Per-module instruction**        | `ModuleScript` with `ROTATE` commands — current executable format                           |
| **Instruction patches**           | AI controller (product); heuristic/bracket recovery internal safety (EPIC-10)               |
| **Static validation**             | Pre-simulation checks on modules, ops, speed, duration                                      |
| **Open-loop simulation**          | Deterministic 2D integrator; instruction computed upfront                                   |
| **Scoring**                       | Target tolerance (distance to point or legacy drive-distance)                               |

## Out of Scope for MVP

The following are explicitly **not** part of the nearest MVP (architecture must **not block** them later):

- Real sensors / cameras
- Robot constructor or configurable chassis
- Manipulator / gripper modules
- Closed-loop runtime execution (mid-run feedback)
- **Ollama / n8n engineering critic** (post-MVP)
- Full PPO / Gymnasium RL framework
- Real hardware execution
- Database-heavy persistence _(in-memory session acceptable; DB optional/post-MVP)_
- Obstacles, terrain editor, 3D viewport
- Autonomous agent that bypasses validator/compiler
- Generated executable JavaScript as robot control
- Production deployment or cloud infrastructure
- Full Instruction Plan runtime _(ModuleScript remains executable format; formal runtime in EPIC-12)_

## Architectural Constraints (MVP)

1. **Parser → Intent only.** Mission parser outputs `MissionIntent` (e.g. `reach_point_2d`). Never emits motor commands or simulation code.
2. **Compiler → Initial instruction only.** Maps intent + robot definition to validated `ModuleScript` (v1).
3. **AI → Patch only.** Optimizer and controller propose patches, not direct execution or arbitrary code.
4. **Backend is source of truth.** Validation, simulation, scoring, patch application, and training sessions live in the ModuBot API — not in n8n, not in the browser, not in the LLM.
5. **Untrusted AI output.** All LLM responses (post-MVP) are validated with schemas before use.
6. **Deterministic simulation.** Same script + same config → same result.
7. **AI-only product UX (EPIC-10 — DONE).** Run / Train in UI; heuristic stays internal for safety. Legacy `trainingStrategy` API retained for regression.
8. **Module-aware.** Patches target only installed modules and allowed fields.
9. **Web → API only.** Browser never calls controller, Ollama, or n8n directly.

## MVP Deliverables by Epic

| Epic       | Deliverable                                                                          |
| ---------- | ------------------------------------------------------------------------------------ |
| EPIC-00–08 | Monorepo through local AI controller foundation — **DONE**                           |
| EPIC-09    | Self-learning controller loop — patches, reasons, telemetry, trajectory-ready output |
| EPIC-10    | 2D mission lab — **DONE**: Run/Train, 2D map, Attempt Explorer, AI-only UX           |
| EPIC-11    | Goal Sensor / Camera Observation — observation evidence from 2D paths                |
| EPIC-11    | 2D map training UI                                                                   |
| EPIC-12    | Attempt history & instruction runtime, `best_known`                                  |
| EPIC-13    | Observation hooks (schema/API/UI placeholder)                                        |
| EPIC-14    | Demo polish, GitHub packaging, MVP completion report                                 |
| Post-MVP   | Ollama / n8n engineering critic                                                      |

See [development-plan.md](./development-plan.md) and [reports/EPIC-07.md](./reports/EPIC-07.md).

## Related Documents

- [architecture.md](./architecture.md) — instruction-centric system architecture, nearest MVP pipeline
- [ai-architecture.md](./ai-architecture.md) — Level A/B/C maturity, patch model
- [domain-model.md](./domain-model.md) — World2D, TargetPoint, TrainingAttempt, ModuleScript
- [ui-wireframe.md](./ui-wireframe.md) — 2D map Training Lab UI
- [reports/EPIC-07.md](./reports/EPIC-07.md) — training loop completion report
- [simulation-assumptions.md](./simulation-assumptions.md) — physics and success rules
- [devops-architecture.md](./devops-architecture.md) — Docker-first local lab
- [development-plan.md](./development-plan.md) — full epic roadmap
