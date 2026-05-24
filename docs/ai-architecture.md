# ModuBot AI — Two-Layer AI Architecture

> **Architecture decision** · Last updated: 2026-05-23

## Summary

ModuBot AI uses a **local two-layer AI architecture** — not a single “magic neural network.”

| Layer                    | Technology                                              | Role                                                                     |
| ------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Engineering LLM**      | Ollama (`qwen3-coder-next` or `qwen3`)                  | Parses missions, explains failures, proposes constrained patch rationale |
| **Trainable controller** | Python + PyTorch (PPO via Stable-Baselines3 or TorchRL) | Learns script parameters from simulation reward; updates policy weights  |

**Final AI output is always a validated `ModuleScript`:** executable per-module instructions (motors, battery, later sensors/arm).

```
LLM thinks and explains.
Controller learns.
Simulator verifies.
Validator prevents cheating.
Result → instructions for each module.
```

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

## Layer 2 — Trainable Controller (Policy Network)

Implemented as a **separate Python service** (not inside the LLM).

### Responsibilities

```
telemetry + mission target + previous script
              ↓
    policy network (small MLP / similar)
              ↓
    next ModuleScript parameters
              ↓
    simulation → reward → weight update
```

The controller learns parameters such as:

- `speed_left`, `speed_right`
- `durationMs`
- `brake_time`, `correction_factor` _(future)_

### Stack

| Component     | Choice                                                        |
| ------------- | ------------------------------------------------------------- |
| Runtime       | Python 3.11+                                                  |
| Framework     | PyTorch                                                       |
| RL algorithms | PPO via Stable-Baselines3 or TorchRL                          |
| Integration   | HTTP/gRPC from ModuBot API (`packages/training` orchestrates) |

The controller **does not** parse natural language. It optimizes **validated script parameters** within bounds enforced by `@modubot/dsl`.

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

### Step 3 — Compiler → initial naive `ModuleScript`

```json
{
  "scriptId": "drive_10m_initial",
  "commands": [
    { "moduleId": "left_motor", "op": "ROTATE", "speed": 0.7, "durationMs": 14000 },
    { "moduleId": "right_motor", "op": "ROTATE", "speed": 0.7, "durationMs": 14000 }
  ]
}
```

### Step 4 — Simulation run #1

| Field  | Value  |
| ------ | ------ |
| Target | 10.0 m |
| Actual | 8.6 m  |
| Error  | −1.4 m |
| Score  | 62     |

### Step 5 — Optimizer / controller updates script

```
- durationMs: 14000  →  durationMs: 15300
```

(or adjust `speed`: 0.70 → 0.74)

### Step 6 — Simulation run #2

| Field  | Value  |
| ------ | ------ |
| Actual | 9.7 m  |
| Error  | −0.3 m |
| Score  | 88     |

### Step 7 — Convergence

| Field  | Value       |
| ------ | ----------- |
| Actual | 10.04 m     |
| Error  | +0.04 m     |
| Score  | 99          |
| Status | **SUCCESS** |

Example fixtures: [examples/scripts/drive-10m-initial-script.json](../examples/scripts/drive-10m-initial-script.json).

---

## Maturity Levels

Three levels of “learning” — implement in order:

### Level A — Script optimizer without weights _(EPIC-07)_

Deterministic heuristics, no neural network:

- Undershoot → increase `durationMs` (or `speed` within bounds)
- Overshoot → decrease `durationMs`

Proves the full pipeline: parse → compile → simulate → patch → re-simulate → history.

### Level B — Trainable policy model _(EPIC-08)_

Small policy network:

- Input: simulation state summary, mission target, previous script params
- Output: proposed parameter deltas
- Updates weights from reward across many simulation episodes

This is the **real “weight update”** path — not the LLM.

### Level C — LLM + RL together _(EPIC-07 + EPIC-08 + EPIC-09)_

| Component  | Role                                             |
| ---------- | ------------------------------------------------ |
| LLM        | Strategy explanation, high-level patch rationale |
| Controller | Parameter learning via simulation                |
| Validator  | Hardware constraint enforcement                  |
| Simulator  | Ground truth for reward                          |

---

## Architectural Decision (canonical)

> **ModuBot AI uses a local two-layer AI architecture.**
>
> A local LLM, served through Ollama, is used as an **engineering reasoning layer**: it parses missions, explains failures, and proposes constrained script patches.
>
> A separate **trainable controller**, implemented as a small local PyTorch policy model, learns from repeated simulation runs. It updates its weights based on telemetry, reward, and mission success, then outputs improved per-module instructions.
>
> The final AI output is always a validated **`ModuleScript`**: a set of executable instructions for each installed robot element.

---

## Roadmap Mapping

| Epic     | Focus                              | AI involvement                      |
| -------- | ---------------------------------- | ----------------------------------- |
| EPIC-03  | Simulation Core                    | None — deterministic sim            |
| EPIC-04  | Module Command DSL                 | None — per-module instructions      |
| EPIC-05  | Mission Parser / Initial Compiler  | Rule-based first; LLM later         |
| EPIC-06  | Simulation Runner API              | None — run script, return telemetry |
| EPIC-07  | Training Loop / Script Optimizer   | Level A — heuristic optimizer       |
| EPIC-08  | Local AI Controller                | Level B — PyTorch policy            |
| EPIC-09  | Ollama Engineering Critic          | Level C — LLM reasoning layer       |
| EPIC-10+ | UI, telemetry history, demo polish | Presentation and persistence        |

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
                 (EPIC-09)
```

The API remains **source of truth** for validation, simulation, and scoring. The controller service proposes patches; the API validates and applies them.

---

## Related Documents

- [architecture.md](./architecture.md) — full pipeline stages
- [local-llm-strategy.md](./local-llm-strategy.md) — LLM contracts and provider modes
- [development-plan.md](./development-plan.md) — epic roadmap
- [mvp-scope.md](./mvp-scope.md) — MVP boundaries
- [devops-architecture.md](./devops-architecture.md) — Docker services
