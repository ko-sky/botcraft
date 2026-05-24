# ModuBot AI — Two-Layer AI Architecture

> **Architecture decision** · Last updated: 2026-05-24  
> **Migration:** [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) — EPIC-07.5 before EPIC-08

## Summary

ModuBot AI is a system of **updatable instructions for a modular robot** — not a two-motor duration tuner. The two-motor car is the first implemented case; AI architecture must generalize to future modules (camera, sensors, manipulator, etc.).

ModuBot uses a **local two-layer AI architecture** — not a single “magic neural network.”

| Layer                    | Technology                                              | Role                                                                            |
| ------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Engineering LLM**      | Ollama (`qwen3-coder-next` or `qwen3`)                  | Parses missions, explains failures, proposes constrained patch rationale        |
| **Trainable controller** | Python + PyTorch (PPO via Stable-Baselines3 or TorchRL) | Proposes **instruction patches** from simulation reward; updates policy weights |

**Canonical principle:**

```
AI proposes instruction patches.
Backend validates.
Simulation proves.
Robot executes only validated instructions.
```

**Final AI output is never raw execution.** It is always a validated **instruction** — today `ModuleScript`, evolving toward versioned **Instruction Plan** with patch history. See [architecture.md](./architecture.md) and [domain-model.md](./domain-model.md).

```
LLM thinks and explains.
Controller proposes patches.
Simulator verifies.
Validator prevents cheating.
Result → validated per-module instructions.
```

## Instruction Patch as Primary AI Output

AI does **not** emit a full executable script on every iteration. It emits an **Instruction Patch** — a bounded change proposal:

| Patch kind        | Example                                        |
| ----------------- | ---------------------------------------------- |
| Parameter change  | `left_motor.durationMs: 14000 → 15300`         |
| Action add/refine | _(future)_ add `SCAN` on camera module         |
| Timing / ordering | _(future)_ run manipulator after drive segment |

Backend flow after a patch:

1. Apply patch to current instruction version
2. Validate against `RobotDefinition` and module capabilities
3. Create new version with provenance (which controller head, which run)
4. Simulate
5. Record outcome; update `best_known` if improved

AI may patch an existing plan instead of regenerating from scratch. **EPIC-07 (DONE)** implements the first patch loop: `ScriptPatch` / `ModuleScriptPatchResult` for motor `durationMs`; EPIC-08 generalizes to formal `InstructionPatch` and learned heads.

## Module-Aware AI Controller

The controller **must not** be built as a model only for `left_motor` / `right_motor`. It is **module-aware**:

| Requirement                 | Description                                    |
| --------------------------- | ---------------------------------------------- |
| Know installed modules      | Read `RobotDefinition.modules`                 |
| Know capabilities           | Actuation, observation, constraints per module |
| Respect constraints         | Never propose values outside module limits     |
| Patch existing modules only | No commands for absent hardware                |
| Use simulation results      | Reward, telemetry, error drive patch proposals |
| Use observations _(future)_ | Camera, gyro, battery events inform patches    |

**First implemented case (EPIC-08 MVP):** change rotation duration for two motors — architecturally this is the **Motor Duration Head**, not the whole system.

## Multi-Head Policy Architecture

The controller evolves as **Module Instruction Policy** with multiple specialized heads — not one scalar regressor over motor durations.

```
                    ┌─────────────────────┐
  robot modules +   │  Module Instruction │
  mission + history │  Policy (shared trunk)│
  + telemetry       └──────────┬──────────┘
                               │
         ┌─────────────────────┼─────────────────────┐
         ▼                     ▼                     ▼
  Motor Duration Head   Motor Speed Head    … future heads
  (EPIC-08 first)       (roadmap)
```

### Implemented first: Motor Duration Head

- Input: mission target, telemetry summary, current motor commands
- Output: `InstructionPatch` for `durationMs` on `left_motor` / `right_motor`
- Trained via simulation reward (PPO)

### Future heads (roadmap)

| Head                       | Module(s)        | Patch target                     |
| -------------------------- | ---------------- | -------------------------------- |
| Motor Speed Head           | motors           | `speed`                          |
| Differential Drive Head    | left/right motor | paired speed deltas for steering |
| Sensor Scan Head           | sensors, camera  | scan pattern, duration           |
| Camera Tracking Head       | camera           | track target, FOV adjustment     |
| Gyro Stabilization Head    | gyro, motors     | speed reduction on instability   |
| Manipulator Reach Head     | arm              | reach sequence, approach         |
| Gripper Force Head         | gripper          | force, open/close timing         |
| Leg Gait Head              | legs             | gait parameters                  |
| Multi-Module Sequence Head | cross-module     | ordering, parallel segments      |

Heads share context (robot module graph, mission, history) but emit **patches scoped to their module types**. Backend merges and validates before simulation.

## EPIC-02 Context: Contracts First, AI Later

EPIC-02 delivered **domain contracts only** — Zod schemas, fixtures, diagnostic wiring. It explicitly did **not** implement:

- AI parser
- Simulation runner (product API)
- Training loop
- Optimizer

That is **not** “AI is unnecessary.” It means AI arrives **later on the roadmap**, after deterministic simulation, DSL, and compiler foundations exist. Without a good simulator, there is nothing to learn from.

See [reports/EPIC-02.md](./reports/EPIC-02.md) — _Explicitly not implemented_ and follow-up to EPIC-03+.

---

## Layer 1 — Local LLM (Engineering Assistant)

Served through **Ollama** at `http://localhost:11434/api` (`/api/chat`, `/api/generate`).

### Responsibilities

| Task              | Input                     | Output                       |
| ----------------- | ------------------------- | ---------------------------- |
| Mission parsing   | Natural language          | `MissionIntent` draft        |
| Failure diagnosis | Telemetry + failed script | Human-readable diagnosis     |
| Patch rationale   | Diagnosis + constraints   | Constrained patch suggestion |
| Explanation       | Patch + history           | UI / report text             |

### What the LLM must **not** do

- Directly control physics or simulation state
- Generate arbitrary executable code
- Bypass static validation
- Invent modules or hardware not on the robot
- Replace the trainable controller’s weight updates
- Emit patches for modules not on the robot

### Recommended models

| Use case                            | `OLLAMA_MODEL`     | Notes                                                        |
| ----------------------------------- | ------------------ | ------------------------------------------------------------ |
| Coding / agentic assist (preferred) | `qwen3-coder-next` | Coding-focused; good for structured JSON and patch reasoning |
| General fallback                    | `qwen3`            | Open-weight family; broader NL understanding                 |

```bash
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen3-coder-next
# or: OLLAMA_MODEL=qwen3
```

Rule-based parser remains the **default** until EPIC-09. LLM output is always **untrusted** until API Zod validation.

Details: [local-llm-strategy.md](./local-llm-strategy.md).

---

## Layer 2 — Trainable Controller (Module Instruction Policy)

Implemented as a **separate Python service** (not inside the LLM).

### Responsibilities

```
robot modules + capabilities
telemetry + mission target + observations? + current instruction
              ↓
    shared trunk + active policy head(s)
              ↓
    InstructionPatch (module-scoped)
              ↓
    backend apply → validate → simulate → reward → weight update
```

The controller learns to propose patches such as:

- `durationMs`, `speed` _(Motor Duration / Speed heads — EPIC-08)_
- `brake_time`, `correction_factor` _(future)_
- scan parameters, grip force, gait phase _(future heads)_

### Stack

| Component     | Choice                                                        |
| ------------- | ------------------------------------------------------------- |
| Runtime       | Python 3.11+                                                  |
| Framework     | PyTorch                                                       |
| RL algorithms | PPO via Stable-Baselines3 or TorchRL                          |
| Integration   | HTTP/gRPC from ModuBot API (`packages/training` orchestrates) |

The controller **does not** parse natural language. It proposes **validated instruction patches** within bounds enforced by `@modubot/dsl` and module capability metadata.

### Closed-loop readiness (EPIC-08 contracts)

EPIC-08 does not require full closed-loop execution. Controller API should accept optional **observations** in input so future closed-loop runs do not require breaking changes:

- Open-loop (MVP): observations empty; patch based on post-run telemetry only
- Closed-loop (future): mid-run observations trigger patch proposals between segments

---

## End-to-End Flow (Drive 10 m)

### Step 1 — User mission

```
"Проедь 10 метров" / "Drive 10 meters"
```

### Step 2 — Parser → `MissionIntent`

Rule-based (EPIC-05) or LLM draft (EPIC-09):

```json
{
  "type": "drive_distance",
  "direction": "forward",
  "distanceMeters": 10,
  "toleranceMeters": 0.2
}
```

### Step 3 — Compiler → initial instruction v1 (`ModuleScript`)

```json
{
  "scriptId": "drive_10m_initial",
  "commands": [
    { "moduleId": "left_motor", "op": "ROTATE", "speed": 0.7, "durationMs": 14000 },
    { "moduleId": "right_motor", "op": "ROTATE", "speed": 0.7, "durationMs": 14000 }
  ]
}
```

### Step 4 — Simulation run #0 (baseline)

| Field  | Value    |
| ------ | -------- |
| Target | 10.0 m   |
| Actual | ~2.832 m |
| Status | failed   |

### Step 5 — Optimizer → `ScriptPatch` (EPIC-07)

Duration scale ~3.53× on both motors (`patchModuleScriptFromMetrics`):

```
durationMs: 14000 → ~49420 (left_motor + right_motor)
```

### Step 6 — Simulation run #1

| Field  | Value       |
| ------ | ----------- |
| Actual | ~9.999 m    |
| Status | **success** |
| Score  | best run ★  |

Typical session: **2 runs**, `stopReason: success`. Via `POST /training/run`.

Example fixtures: [examples/scripts/drive-10m-initial-script.json](../examples/scripts/drive-10m-initial-script.json).

---

## Maturity Levels

Three levels of “learning” — implement in order:

### Level A — Script optimizer without weights _(EPIC-07 — **DONE**)_

Deterministic heuristics, no neural network — delivered in `@modubot/training`:

- Undershoot → scale `durationMs` proportionally (clamped); overshoot → reduce scale
- `POST /training/run` — full patch loop with run history and `bestRun`
- Web script diff and training summary

Proves the **instruction patch pipeline**: parse → compile → simulate → patch → re-simulate → best selection. Report: [reports/EPIC-07.md](./reports/EPIC-07.md).

### Level B — Trainable module-aware policy _(EPIC-08, after EPIC-07.5)_

**Optional** patch strategy — **does not replace** Level A heuristic.

| Mode                                         | Behavior                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Default (no controller / heuristic strategy) | Same as EPIC-07: duration scale via `patchModuleScriptFromMetrics`, `POST /training/run`          |
| AI strategy enabled                          | Controller proposes module-scoped instruction patch; backend applies + DSL validates + sim proves |

Multi-head policy architecture; first head: **Motor Duration**:

- Input: module graph, simulation summary, mission target, instruction candidate, optional observations
- Output: proposed instruction patch (backend-owned apply + validate)
- Updates weights from reward across simulation episodes

EPIC-07.5 (Streams A–H) added terminology, pluggable strategies, API compatibility, and regression anchors so EPIC-08 plugs in without forking the training loop. See [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) and [reports/EPIC-07.5.md](./reports/EPIC-07.5.md).

This is the **weight update** path — not the LLM.

### Level C — LLM + RL together _(EPIC-07 + EPIC-08 + EPIC-09)_

| Component  | Role                                             |
| ---------- | ------------------------------------------------ |
| LLM        | Strategy explanation, high-level patch rationale |
| Controller | Patch learning via simulation (module-aware)     |
| Validator  | Hardware and capability enforcement              |
| Simulator  | Ground truth for reward                          |
| Runtime    | Version history, best_known, patch provenance    |

---

## Architectural Decision (canonical)

> **ModuBot AI uses a local two-layer AI architecture for updatable modular instructions.**
>
> A local LLM, served through Ollama, is used as an **engineering reasoning layer**: it parses missions, explains failures, and proposes constrained patch rationale.
>
> A separate **trainable controller**, implemented as a module-aware PyTorch policy with multiple heads, learns from repeated simulation runs. It proposes **instruction patches** — not direct robot control — based on telemetry, reward, and mission success.
>
> The backend validates every patch. Simulation proves outcome. The final artifact is always a **validated instruction** for installed modules only.

---

## Roadmap Mapping

| Epic      | Focus                              | AI involvement                                                 |
| --------- | ---------------------------------- | -------------------------------------------------------------- |
| EPIC-03   | Simulation Core                    | None — deterministic sim                                       |
| EPIC-04   | Module Command DSL                 | None — per-module instructions                                 |
| EPIC-05   | Mission Parser / Initial Compiler  | Rule-based first; LLM later                                    |
| EPIC-06   | Simulation Runner API              | None — run script, return telemetry                            |
| EPIC-07   | Training Loop / Script Optimizer   | **DONE** — Level A duration patches, `/training/run`, best run |
| EPIC-07.5 | Module-aware migration prep        | **DONE** — terminology, strategies, regression contract        |
| EPIC-08   | Local AI Controller                | Level B — **optional** AI strategy; Motor Duration Head first  |
| EPIC-09   | Ollama Engineering Critic          | Level C — LLM reasoning layer                                  |
| EPIC-10+  | UI, telemetry history, demo polish | Presentation and persistence                                   |
| EPIC-11+  | Instruction Runtime formalization  | Patch merge, diff, lifecycle states, observations              |

Neural trainability appears **after** simulation core — not instead of it.

See [development-plan.md](./development-plan.md).

---

## Service Topology (future)

```
┌─────────┐     ┌─────────┐     ┌──────────────┐
│   web   │────▶│   api   │────▶│  controller  │  Python/PyTorch (EPIC-08)
└─────────┘     └────┬────┘     └──────────────┘
                     │
         ┌───────────┼───────────┐
         ▼           ▼           ▼
      sim/dsl    n8n/ollama   training
                 (EPIC-09)    (patches + versions)
```

The API remains **source of truth** for validation, simulation, and scoring. The controller service proposes patches; the API validates, applies, and versions them. **Heuristic strategy remains default** when AI is disabled.

---

## Related Documents

- [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) — migration principles, EPIC-07 frozen contract
- [architecture.md](./architecture.md) — full pipeline, Instruction Runtime, open/closed loop
- [domain-model.md](./domain-model.md) — InstructionPlan, InstructionPatch, ModuleCapability
- [local-llm-strategy.md](./local-llm-strategy.md) — LLM contracts and provider modes
- [development-plan.md](./development-plan.md) — epic roadmap
- [mvp-scope.md](./mvp-scope.md) — MVP boundaries
