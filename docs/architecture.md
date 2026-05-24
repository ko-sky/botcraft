# ModuBot AI — System Architecture

> **EPIC-00.2** · Pipeline and boundaries · Last updated: 2026-05-24  
> **Scope update:** instruction-centric modular robot architecture (see §System Vision)  
> **Migration:** [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) — EPIC-07.5 prep before EPIC-08

## System Vision

ModuBot AI is **not** a system that merely tunes `durationMs` for two motors. It is a system of **updatable instructions for a modular robot**.

The current two-motor car (`simple_car_v1`) is the **first educational case**. The architecture must be ready for future modules: cameras, sensors, gyroscope, manipulator, gripper, legs, drill, magnet, solar panel, and other actuators and observers.

AI does **not** control the robot directly. AI **proposes instruction updates** for specific modules. The backend validates, simulation proves, and only then does the robot execute.

## Design Principle

ModuBot separates **intent extraction** from **robot execution**. Natural language and LLMs operate only at the mission layer. All robot behavior is produced by deterministic compilation, validation, and simulation.

**EPIC-02** fixed domain contracts only — it did not implement AI parser, simulation runner, training loop, or optimizer. That deferral is intentional: AI layers land **after** deterministic sim, DSL, and compiler (see [ai-architecture.md](./ai-architecture.md)).

## Canonical Architectural Principle

```
AI proposes.
Backend validates.
Simulation proves.
Robot executes only validated instructions.
```

By layer:

| Layer             | Responsibility                                              |
| ----------------- | ----------------------------------------------------------- |
| **AI Controller** | Proposes instruction updates (patches), never raw execution |
| **Backend**       | Applies updates safely; validates constraints               |
| **Simulation**    | Checks physical outcome                                     |
| **Robot modules** | Execute only validated commands                             |

AI **must not**:

- Generate arbitrary executable code
- Bypass DSL validation
- Execute commands directly
- Create actions for modules that are not installed
- Violate physical constraints of modules

## Modular Robot Model

The robot is a **set of modules**, not a fixed car. Each module is described by three aspects — the foundation of a future **capability graph**:

| Aspect          | Question answered   | Example (motor)                    |
| --------------- | ------------------- | ---------------------------------- |
| **Actuation**   | What can it do?     | rotate, stop                       |
| **Observation** | What can it report? | _(none in MVP motors)_             |
| **Constraints** | What limits apply?  | max speed, max power, duration cap |

Future module examples:

| Module      | Actuation         | Observation            | Constraints              |
| ----------- | ----------------- | ---------------------- | ------------------------ |
| Camera      | scan, track       | objects in view        | FOV, range               |
| Gyroscope   | —                 | orientation, stability | sample rate              |
| Manipulator | reach, grab, lift | reach status           | payload limit, workspace |
| Battery     | supply energy     | remaining charge       | capacity                 |
| Gripper     | open, close, grip | grip force             | max force                |

MVP implements only `left_motor`, `right_motor`, and `battery`. Domain schemas and validation already target **per-module** commands; the architecture extends to additional module types without changing the core principle.

## Instruction System

### ModuleScript _(current executable form — preserved)_

`ModuleScript` is the **first simple instruction format** — a flat list of per-module commands. It remains the **executable artifact** through EPIC-07.5 and EPIC-08 MVP.

In migration terminology (EPIC-07.5), a validated `ModuleScript` is an **instruction candidate**. EPIC-07’s `/training/run` loop produces versioned candidates per run and selects a `bestRun` — without yet adopting a separate Instruction Plan runtime.

**Do not remove or replace `ModuleScript` during EPIC-07.5 / EPIC-08 prep.** New layers wrap and patch it; simulation still consumes validated `ModuleScript` only.

### Instruction Plan _(architectural target — not EPIC-07 execution format)_

An **Instruction Plan** is not just a command list. It is a **future versioned plan for controlling robot modules** with:

- Multiple modules
- Parallel and sequential actions
- Parameter updates per module
- Change history
- Validation after each change
- Version comparison and best-version selection

AI is **not required** to regenerate a full plan each time. AI may propose an **Instruction Patch** against the current plan.

### Instruction Patch _(primary AI output)_

The AI output is **not** a ready-to-run script. It is a **bounded change proposal**:

- For module X, change parameter Y
- For module X, add or refine action Z
- For module X, change timing / ordering

Backend then:

1. Applies the patch
2. Checks admissibility (modules exist, ops allowed, constraints)
3. Creates a new instruction version
4. Runs simulation
5. Persists the result

This preserves engineering control. See [domain-model.md](./domain-model.md) for entity shapes.

### Instruction Version Lifecycle

Each instruction version has a lifecycle state:

| State        | Meaning                               |
| ------------ | ------------------------------------- |
| `draft`      | Created, not yet validated            |
| `candidate`  | Patch applied, pending validation     |
| `validated`  | Passed static validator               |
| `simulated`  | Simulation completed                  |
| `best_known` | Selected best version for the mission |
| `rejected`   | Failed validation or simulation       |
| `archived`   | Superseded or explicitly retired      |

Provenance (why this version exists):

| Origin                    | Epic / component |
| ------------------------- | ---------------- |
| Initial compiler output   | EPIC-05          |
| Heuristic optimizer patch | EPIC-07          |
| AI controller patch       | EPIC-08          |
| Manual correction         | UI / operator    |
| LLM critic suggestion     | post-MVP         |

The system must answer: which run produced this version, which patch was applied, whether validation passed, simulation outcome, and why it became `best_known`. **EPIC-07 (DONE)** delivers in-memory run history, `bestRun` selection, and script diff in the web UI — this evolves into the full **instruction versioning pattern** with attempt trajectories, persistence, and lifecycle states (EPIC-12).

## Nearest MVP Architecture

The visual learning MVP (EPIC-09–14) extends the existing pipeline: **EPIC-09 (DONE)** delivers verifiable self-learning (policy checkpoint + evidence); **EPIC-10–11** add 2D target-point missions and map UI; **EPIC-12–14** add history, observation hooks, and demo polish.

```
Robot assembly fixture
      ↓
2D World + TargetPoint (+ start Pose2D)          ← EPIC-10
      ↓
MissionIntent (reach_point_2d)
      ↓
Compiler → initial ModuleScript / InstructionCandidate
      ↓
Training loop → multiple TrainingAttempts        ← EPIC-12 formalizes history
      ↓
Heuristic or local_ai proposes InstructionPatch
      ↓
Backend applies patch → DSL validates
      ↓
Simulation emits telemetry (+ trajectory in EPIC-10+)
      ↓
Scoring selects best_known
      ↓
(local_ai) experiences → controller POST /train → checkpoint   ← EPIC-09 DONE
      ↓
Next local_ai session uses updated policyVersion / checkpointId
      ↓
UI renders attempts on 2D map (EPIC-11) — selected = thick, others = dashed, best = marked
      ↓
Click attempt → details panel (instructions, patch reason, telemetry, observations EPIC-13)
```

**Clarifications:**

- **Open-loop only** for MVP — instruction computed upfront; no mid-run sensor feedback.
- **Observations** captured as future-ready fields only (EPIC-13); real sensors/cameras are post-MVP.
- **Heuristic default; `local_ai` opt-in** — unchanged from EPIC-07/08; EPIC-09 adds learning evidence and checkpoint reuse proof.
- **LLM critic (post-MVP)** — not on the critical path to the 2D map demo.
- **ModuleScript** remains the executable format; full Instruction Plan runtime is EPIC-12+, not a blocker for MVP visuals.

## Open-Loop vs Closed-Loop

Two execution modes must be distinguished architecturally:

### Open-loop _(current MVP)_

Instruction is computed upfront and executed **without feedback during motion**.

Example: drive 10 meters with fixed motor durations.

### Closed-loop _(future-ready contracts)_

Instruction may be **updated or switched** based on observations during execution.

Future examples:

- Camera sees obstacle → adjust movement
- Gyroscope reports instability → reduce speed
- Beacon not found → widen camera scan
- Manipulator out of reach → drive closer
- Low battery → switch to economical scenario

EPIC-08 does **not** need full closed-loop implementation, but its contracts (module-aware patches, observation hooks, versioned plans) must **not block** this mode. See §Observations and Feedback Loop below.

## Observations and Feedback Loop

Current MVP is open-loop: no mid-run feedback. Future architecture supports **observations** from modules:

| Source      | Example observation |
| ----------- | ------------------- |
| Camera      | beacon visible      |
| Sensor      | obstacle detected   |
| Gyroscope   | instability         |
| Battery     | low charge          |
| Manipulator | target out of reach |

Future control loop:

```
instruction → simulation → telemetry + observations
       ↑                              ↓
       └── controller ← instruction patch ←──┘
```

AI controller and instruction runtime must be able to consume observations when proposing patches. MVP schemas reserve extension points; observation types are defined in [domain-model.md](./domain-model.md).

## Two-Layer AI _(MVP + post-MVP)_

ModuBot uses **distinct AI roles** — not one monolithic model:

| Layer                    | Technology                            | Role                                                                      | MVP status                    |
| ------------------------ | ------------------------------------- | ------------------------------------------------------------------------- | ----------------------------- |
| **Trainable controller** | Python + PyTorch policy network       | Propose instruction patches from simulation reward; update weights        | **EPIC-08 — DONE** (optional) |
| **Heuristic optimizer**  | `@modubot/training` rules             | Duration patches without weights — default strategy                       | **EPIC-07 — DONE**            |
| **Engineering LLM**      | Ollama (`qwen3-coder-next` / `qwen3`) | Parse missions, diagnose failures, patch rationale _(not patch executor)_ | **Post-MVP**                  |

```
Controller/heuristic propose patches.  Simulator verifies.  Validator prevents cheating.
Final output → validated instruction (ModuleScript).
LLM critic (post-MVP) adds human-readable rationale only — not required for visual MVP.
```

Maturity path: **Level A** heuristic optimizer (**EPIC-07 — DONE**) → **Level B1** module-aware policy (**EPIC-08 — DONE**) → **Level B2** self-learning loop (**EPIC-09 — DONE**) → **Level C** LLM critic (**post-MVP**, not required for visual MVP). Full specification: [ai-architecture.md](./ai-architecture.md).

## Layer Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│  Mission layer: Parser → MissionIntent                          │
├─────────────────────────────────────────────────────────────────┤
│  Compilation: Mission Compiler → initial instruction            │
├─────────────────────────────────────────────────────────────────┤
│  Instruction Runtime (roadmap)                                  │
│    · current plan version · apply patches · version history     │
│    · telemetry + observations · best_known selection            │
├─────────────────────────────────────────────────────────────────┤
│  Static Validator → Simulation Runtime → Scoring                │
├─────────────────────────────────────────────────────────────────┤
│  AI: Optimizer (L7) / Controller (L8) / LLM Critic (L9)       │
│    → Instruction Patch proposals (not direct execution)         │
└─────────────────────────────────────────────────────────────────┘
                              ↓
                    Robot modules (execute validated only)
```

### Instruction Runtime _(roadmap layer)_

A dedicated layer between DSL / compiler / training and simulation runtime:

| Responsibility            | Description                                      |
| ------------------------- | ------------------------------------------------ |
| Hold current plan version | Single source of truth for active instruction    |
| Apply instruction patches | Merge AI/optimizer proposals safely              |
| Module compatibility      | Reject patches for missing or wrong module types |
| Create new versions       | Immutable version chain with provenance          |
| Collect telemetry + obs   | Feed controller and history UI                   |
| Compare versions          | Diff and score across runs                       |
| Mark `best_known`         | Select winning plan for mission                  |

First implementation: **EPIC-07 (DONE)** — `@modubot/training` (`runTrainingLoop`, `patchModuleScriptFromMetrics`, `POST /training/run`, web training UI). **EPIC-09** finalizes trajectory-ready attempt output; formal Instruction Runtime with attempt history and persistence: **EPIC-12** (in-memory first).

## End-to-End Pipeline

```
User Command
      ↓
Mission Parser          ← LLM / rules / n8n (untrusted draft)
      ↓
MissionIntent           ← validated structured intent
      ↓
Mission Compiler
      ↓
ModuleScript / Instruction Plan v1   ← per-module commands (MVP: ModuleScript)
      ↓
Static Validator
      ↓
Simulation Runtime
      ↓
Telemetry Collector (+ Observations future)
      ↓
Scoring Engine
      ↓
Instruction Patch proposal
      ↓
Script Optimizer (EPIC-07 — DONE)  ← Level A: heuristic duration patch
      ↓
Trainable Controller (EPIC-08 — DONE) ← Level B: module-aware policy heads
      ↓
New instruction version → validate → simulate → history → trajectory
      ↓
[Post-MVP] Engineering LLM Critic ← optional rationale + NL assist
```

Training loop (all levels):

```
for run in 1..N:
  patch = controller.propose(history, observations?)   # Instruction Patch, not raw script
  plan' = runtime.applyPatch(currentPlan, patch)       # EPIC-07: patchModuleScriptFromMetrics in @modubot/training
  validate(plan')
  result = simulate(plan')
  score = score(result)
  history.append(TrainingRun)
  runtime.recordVersion(plan', patch, result, score)
  optional: LLM critique (post-MVP) — rationale only
return best_known plan
```

---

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

|            |                                                                         |
| ---------- | ----------------------------------------------------------------------- |
| **Input**  | `missionText: string`, optional locale hints                            |
| **Output** | `MissionIntentDraft` → validated `MissionIntent`                        |
| **Owner**  | API (validation); n8n + Ollama _(post-MVP — optional draft generation)_ |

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

- **Rule-based** _(EPIC-05 — default)_ — deterministic EN/RU parsing; `drive_distance` today, `reach_point_2d` in EPIC-10
- **Local LLM via Ollama** _(post-MVP)_ — `LLM_PROVIDER=ollama`
- **n8n orchestration** _(post-MVP)_ — multi-step LLM workflows
- **`LLM_PROVIDER=mock`** — CI and offline dev without GPU

All parser output is treated as **untrusted** until the API validates it with Zod (or equivalent).

---

### 3. Mission Compiler

|            |                                              |
| ---------- | -------------------------------------------- |
| **Input**  | `MissionIntent`, `RobotDefinition`           |
| **Output** | `ModuleScript` (initial instruction version) |
| **Owner**  | API / `packages/dsl`                         |

The compiler converts high-level mission intent into commands for **installed modules only**.

For MVP-0, the only actuators are `left_motor` and `right_motor`. This is the **first case** of module-specific compilation, not the architectural ceiling.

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

Telemetry is stored with the run for replay and scoring. Future: module **observations** attached to runs for closed-loop and controller input.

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

Exact formula in `@modubot/training` (EPIC-07): tier-based score — success runs rank above failed; among successes, lower |error| wins.

---

### 8. Script Optimizer _(EPIC-07 — Level A, **DONE**)_

|            |                                                |
| ---------- | ---------------------------------------------- |
| **Input**  | `TrainingRun[]`, `MissionIntent`, constraints  |
| **Output** | Patched `ModuleScript`, run history, `bestRun` |
| **Owner**  | `@modubot/training`; `POST /training/run`      |
| **Report** | [reports/EPIC-07.md](./reports/EPIC-07.md)     |

**Implemented (Level A):** deterministic duration-only heuristic — no neural weights.

- `patchModuleScriptFromMetrics()` — proportional `durationMs` scale from undershoot/overshoot (clamped)
- `runTrainingLoop()` — simulate → score → patch → validate → repeat; stop on success or `maxRuns`
- `selectBestRun()` — success → min |error| → battery → duration
- Web: run history, ★ best run, script diff (`TrainingResultsPanel`)

Does not patch `speed` (deferred to EPIC-08). Does not persist sessions (EPIC-12). `"drive 10 meters"` typically reaches target in **2 runs** (14 000 ms → ~49 420 ms).

### 9. Trainable Controller _(EPIC-08 — Level B, after EPIC-07.5)_

|            |                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------- |
| **Input**  | Telemetry summary, mission target, robot module graph, instruction candidate, optional observations |
| **Output** | Proposed instruction patch → backend apply → validated candidate                                    |
| **Owner**  | Python/PyTorch service; API orchestrates via `training`                                             |

**Optional patch strategy** — does **not** replace EPIC-07 heuristic. Default `/training/run` uses heuristic duration patching until AI strategy is explicitly selected and controller service is available.

**Module-aware** policy: understands installed modules, capabilities, and constraints; proposes patches **only for existing modules**. **DSL validation remains mandatory** after every AI-proposed patch.

**Multi-head policy architecture:** first head **Motor Duration** (same physical effect as EPIC-07 heuristic, learned weights). Future heads: speed, camera, manipulator, etc. See [ai-architecture.md](./ai-architecture.md) and [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md).

Weight updates happen in the controller service — not in the LLM. Simulation and validator stay in the API/training loop.

### 10. Engineering LLM Critic _(post-MVP — Level C)_

|            |                                                              |
| ---------- | ------------------------------------------------------------ |
| **Input**  | Failed run context, training history                         |
| **Output** | Diagnosis text, constrained patch rationale                  |
| **Owner**  | Ollama (+ optional n8n); API validates all structured output |

**Not on the MVP critical path.** LLM explains failures and suggests high-level strategy. Parameter learning remains with the controller (EPIC-08) or heuristic optimizer (EPIC-07).

---

## Service Boundaries (Local Docker Lab)

```
┌─────────┐     ┌─────────┐     ┌──────────────┐
│   web   │────▶│   api   │────▶│  controller  │  PyTorch policy (EPIC-08, optional)
└─────────┘     └────┬────┘     └──────────────┘
                     │
         ┌───────────┼───────────┐
         ▼           ▼           ▼
    sim / dsl   n8n ──▶ ollama   training
              (post-MVP)     (orchestration + instruction versions)
```

| Service        | Responsibility                                                                       |
| -------------- | ------------------------------------------------------------------------------------ |
| **web**        | UI only; calls API                                                                   |
| **api**        | Schemas, validation, compiler, simulation, scoring, `POST /training/run`, patch loop |
| **controller** | _(EPIC-08)_ Module-aware policy; proposes instruction patches _(optional)_           |
| **n8n**        | _(post-MVP)_ LLM workflow orchestration; never bypasses API validation               |
| **ollama**     | _(post-MVP)_ Local LLM inference                                                     |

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
- **Modularity** — instruction patches target declared modules only

## Data Flow Example (Drive 10 m)

Single mission run (baseline compile — expected to undershoot):

```
POST /mission/run "Drive 10 meters"
  → actual ~2.832 m, missionStatus: failed
```

Training loop (EPIC-07 — instruction patch pipeline):

```
POST /training/run "Drive 10 meters"
  → Run #0: ModuleScript v0 { durationMs: 14000 }, actual ~2.832 m
  → ScriptPatch: durationMs scaled ~3.53× on both motors
  → Run #1: durationMs ~49420, actual ~9.999 m, score success, stopReason: success
  → bestRun: run #1
```

Example files: [examples/missions/drive-10m.json](../examples/missions/drive-10m.json), [examples/scripts/drive-10m-initial-script.json](../examples/scripts/drive-10m-initial-script.json).

## Related Documents

- [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) — EPIC-07 → EPIC-08 migration
- [module-capability-audit-epic-07.5.md](./module-capability-audit-epic-07.5.md) — Stream C capability audit
- [ai-architecture.md](./ai-architecture.md) — two-layer AI, instruction patches, multi-head policy
- [domain-model.md](./domain-model.md) — InstructionPlan, InstructionPatch, module capabilities, versioning
- [reports/EPIC-07.md](./reports/EPIC-07.md) — training loop (Level A, DONE)
- [development-plan.md](./development-plan.md)
- [local-llm-strategy.md](./local-llm-strategy.md)
