# ModuBot AI — System Architecture

> **EPIC-00.2** · Pipeline and boundaries · Last updated: 2026-05-23

## Design Principle

ModuBot separates **intent extraction** from **robot execution**. Natural language and LLMs operate only at the mission layer. All robot behavior is produced by deterministic compilation, validation, and simulation.

**EPIC-02** fixed domain contracts only — it did not implement AI parser, simulation runner, training loop, or optimizer. That deferral is intentional: AI layers land **after** deterministic sim, DSL, and compiler (see [ai-architecture.md](./ai-architecture.md)).

## Two-Layer AI _(planned)_

ModuBot uses **two distinct AI roles**, not one monolithic model:

| Layer                    | Technology                            | Role                                                                   |
| ------------------------ | ------------------------------------- | ---------------------------------------------------------------------- |
| **Engineering LLM**      | Ollama (`qwen3-coder-next` / `qwen3`) | Parse missions, diagnose failures, propose constrained patch rationale |
| **Trainable controller** | Python + PyTorch policy network       | Learn script parameters from simulation reward; update weights         |

```
LLM thinks and explains.  Controller learns.  Simulator verifies.  Validator prevents cheating.
Final output → validated ModuleScript (per-module instructions).
```

Maturity path: **Level A** heuristic optimizer (EPIC-07) → **Level B** policy model (EPIC-08) → **Level C** LLM + RL together (EPIC-09). Full specification: [ai-architecture.md](./ai-architecture.md).

```
User Command
      ↓
Mission Parser          ← LLM / rules / n8n (untrusted draft)
      ↓
MissionIntent           ← validated structured intent
      ↓
Mission Compiler
      ↓
ModuleCommandScript     ← per-module motor commands
      ↓
Static Validator
      ↓
Simulation Runtime
      ↓
Telemetry Collector
      ↓
Scoring Engine
      ↓
Script Optimizer (EPIC-07)  ← Level A: heuristic param mutation
      ↓
Trainable Controller (EPIC-08) ← Level B: PyTorch policy weights
      ↓
Engineering LLM Critic (EPIC-09) ← Level C: rationale + NL assist
      ↓
Improved ModuleScript
```

## Pipeline Stages

### 1. User Command

|            |                                    |
| ---------- | ---------------------------------- |
| **Input**  | Raw text, e.g. `"Drive 10 meters"` |
| **Output** | Same string passed to parser       |
| **Owner**  | Web UI (`ModuBot Training Lab`)    |

The UI collects mission text and triggers parse → compile → run. No business logic in the browser beyond presentation and API calls.

---

### 2. Mission Parser

|            |                                                            |
| ---------- | ---------------------------------------------------------- |
| **Input**  | `missionText: string`, optional locale hints               |
| **Output** | `MissionIntentDraft` → validated `MissionIntent`           |
| **Owner**  | API (validation); n8n + Ollama (optional draft generation) |

**Critical rule:** The parser **only extracts structured mission intent**. It does **not** generate executable control code, motor speeds, or simulation parameters.

Allowed output shape (MVP):

```typescript
{
  type: "drive_distance";
  direction: "forward" | "backward";
  distanceMeters: number;
  toleranceMeters: number;
}
```

Parser implementations:

- **Rule-based** _(EPIC-05 — default)_ — deterministic EN/RU parsing
- **Local LLM via Ollama** _(EPIC-09)_ — `LLM_PROVIDER=ollama`, models `qwen3-coder-next` or `qwen3`
- **n8n orchestration** _(EPIC-09)_ — multi-step LLM workflows
- **`LLM_PROVIDER=mock`** — CI and offline dev without GPU

All parser output is treated as **untrusted** until the API validates it with Zod (or equivalent).

---

### 3. Mission Compiler

|            |                                    |
| ---------- | ---------------------------------- |
| **Input**  | `MissionIntent`, `RobotDefinition` |
| **Output** | `ModuleScript`                     |
| **Owner**  | API / `packages/dsl`               |

The compiler converts high-level mission intent into commands for **installed modules only**.

For MVP-0, the only actuators are:

- `left_motor`
- `right_motor`

Example compilation strategy for `drive_distance` forward:

1. Estimate required wheel rotation time from distance, wheel radius, and nominal speed.
2. Emit equal `ROTATE` commands on both motors (straight line).
3. Attach `scriptId` and reference `robotId`.

The compiler is **deterministic** and **does not call an LLM**.

---

### 4. Static Validator

|            |                                                |
| ---------- | ---------------------------------------------- |
| **Input**  | `ModuleScript`, `RobotDefinition`              |
| **Output** | `ValidationResult` (pass) or structured errors |
| **Owner**  | API / `packages/dsl`                           |

Validation runs **before** simulation. Checks include:

| Check               | Description                                                     |
| ------------------- | --------------------------------------------------------------- |
| Module exists       | Each `moduleId` must exist on the robot                         |
| Operation supported | `op` must be allowed for module type (e.g. `ROTATE` for motors) |
| Speed in range      | `0 ≤ speed ≤ module.maxSpeed`                                   |
| Duration valid      | `durationMs > 0`, within max mission duration                   |
| Script non-empty    | At least one command for drive missions                         |
| Battery feasibility | _(optional MVP)_ rough energy estimate                          |

Failed validation **blocks simulation**. The UI shows readable errors.

---

### 5. Simulation Runtime

|            |                                                       |
| ---------- | ----------------------------------------------------- |
| **Input**  | `ModuleScript`, `RobotDefinition`, `SimulationConfig` |
| **Output** | `SimulationResult` with telemetry stream              |
| **Owner**  | API / `packages/sim`                                  |

Simulation executes the script in a 2D top-down world and determines whether the car reaches the target distance.

Properties:

- Deterministic fixed-timestep integrator
- Flat world, no obstacles (MVP)
- Equal motor speeds → straight motion
- Telemetry sampled at configurable interval

See [simulation-assumptions.md](./simulation-assumptions.md).

---

### 6. Telemetry Collector

|            |                            |
| ---------- | -------------------------- |
| **Input**  | Simulation state each tick |
| **Output** | `TelemetryPoint[]`         |
| **Owner**  | `packages/sim`             |

Each point records: `timeMs`, `x`, `y`, `headingRad`, `velocityMps`, `batteryRemainingWh`, `distanceTravelledMeters`.

Telemetry is stored with the run for replay and scoring.

---

### 7. Scoring Engine

|            |                                                  |
| ---------- | ------------------------------------------------ |
| **Input**  | `SimulationResult`, `MissionIntent`              |
| **Output** | `score: number`, `status: "success" \| "failed"` |
| **Owner**  | API / `packages/training`                        |

MVP scoring (simplified):

```
success if:
  actualDistanceMeters >= target - tolerance
  AND actualDistanceMeters <= target + tolerance

score = f(distance error, duration, battery used)
```

Exact formula defined in EPIC-07. MVP baseline: binary pass/fail plus `errorMeters`.

---

### 8. Script Optimizer _(EPIC-07 — Level A)_

|            |                                               |
| ---------- | --------------------------------------------- |
| **Input**  | `TrainingRun[]`, `MissionIntent`, constraints |
| **Output** | Mutated `ModuleScript`, run history           |
| **Owner**  | API / `packages/training`                     |

Heuristic optimizer — **no neural weights**. Proves the training pipeline:

- Undershoot → increase `durationMs` or `speed` (within bounds)
- Overshoot → decrease `durationMs` or `speed`

Mutates **only allowed command parameters** (`speed`, `durationMs`). Does not invent hardware or new module types.

### 9. Trainable Controller _(EPIC-08 — Level B)_

|            |                                                         |
| ---------- | ------------------------------------------------------- |
| **Input**  | Telemetry summary, mission target, previous script      |
| **Output** | Parameter deltas → validated `ModuleScript`             |
| **Owner**  | Python/PyTorch service; API orchestrates via `training` |

Small **policy network** trained on simulation episodes (PPO via Stable-Baselines3 or TorchRL). This is where **weight updates** happen — not in the LLM.

### 10. Engineering LLM Critic _(EPIC-09 — Level C)_

|            |                                                              |
| ---------- | ------------------------------------------------------------ |
| **Input**  | Failed run context, training history                         |
| **Output** | Diagnosis text, constrained patch rationale                  |
| **Owner**  | Ollama (+ optional n8n); API validates all structured output |

LLM explains failures and suggests **high-level strategy**. Parameter learning remains with the controller (EPIC-08) or heuristic optimizer (EPIC-07).

Training loop (all levels):

```
for run in 1..N:
  script = optimizer.propose(previous runs)   # EPIC-07 heuristic and/or EPIC-08 policy
  validate(script)                            # static validator — always
  result = simulate(script)
  score = score(result)
  history.append(TrainingRun)
  optional: LLM critique (EPIC-09) — rationale only
return best script
```

---

## Service Boundaries (Local Docker Lab)

```
┌─────────┐     ┌─────────┐     ┌──────────────┐
│   web   │────▶│   api   │────▶│  controller  │  PyTorch policy (EPIC-08)
└─────────┘     └────┬────┘     └──────────────┘
                     │
         ┌───────────┼───────────┐
         ▼           ▼           ▼
    sim / dsl   n8n ──▶ ollama   training
                (EPIC-09)        (orchestration)
```

| Service        | Responsibility                                                        |
| -------------- | --------------------------------------------------------------------- |
| **web**        | UI only; calls API                                                    |
| **api**        | Schemas, validation, compiler, simulation, scoring, training loop     |
| **controller** | _(EPIC-08)_ Policy network; proposes param updates from reward        |
| **n8n**        | _(EPIC-09)_ LLM workflow orchestration; never bypasses API validation |
| **ollama**     | _(EPIC-09)_ Local LLM inference (`qwen3-coder-next` / `qwen3`)        |

See [devops-architecture.md](./devops-architecture.md), [n8n-integration.md](./n8n-integration.md), [local-llm-strategy.md](./local-llm-strategy.md).

## Why the Parser Is Constrained

Without this boundary, an LLM could:

- Emit arbitrary motor commands that violate hardware limits
- Skip validation by generating "creative" control code
- Produce non-deterministic behavior unsuitable for training loops
- Invent modules that do not exist on the robot

By restricting the parser to `MissionIntent`, we keep:

- **Testability** — compiler and sim are pure functions
- **Safety** — static validation catches bad scripts before execution
- **Optimizability** — training loop searches a bounded parameter space
- **Portfolio clarity** — clean separation of AI assist vs. engineering core

## Data Flow Example (Drive 10 m)

Initial compile (naive script — expected to undershoot until optimizer):

```
"Drive 10 meters"
  → MissionIntent { type: drive_distance, direction: forward, distanceMeters: 10, toleranceMeters: 0.2 }
  → ModuleScript { left_motor ROTATE 0.7 14000ms, right_motor ROTATE 0.7 14000ms }
  → ValidationResult { ok: true }
  → Run #1: actual 8.6 m, score 62
  → Optimizer patch: durationMs 14000 → 15300
  → Run #2: actual 9.7 m, score 88
  → Run #3: actual 10.04 m, score 99, status: success
```

Example files: [examples/missions/drive-10m.json](../examples/missions/drive-10m.json), [examples/scripts/drive-10m-initial-script.json](../examples/scripts/drive-10m-initial-script.json).

## Related Documents

- [ai-architecture.md](./ai-architecture.md) — two-layer AI decision, maturity levels, roadmap mapping
- [domain-model.md](./domain-model.md)
- [mvp-scope.md](./mvp-scope.md)
- [development-plan.md](./development-plan.md)
- [local-llm-strategy.md](./local-llm-strategy.md)
