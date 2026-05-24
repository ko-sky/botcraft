# ModuBot AI — Local LLM Strategy

> **EPIC-00.12** · Engineering LLM layer (Layer 1 of two-layer AI) · Last updated: 2026-05-24

## Two-Layer AI Overview

ModuBot separates **engineering reasoning** (this document) from **trainable control** ([ai-architecture.md](./ai-architecture.md)):

| Layer                    | Technology             | Epic    |
| ------------------------ | ---------------------- | ------- |
| **Engineering LLM**      | Ollama                 | EPIC-14 _(post-MVP)_ |
| **Trainable controller** | PyTorch policy network | EPIC-08 |

The LLM **thinks and explains**. The controller **learns weights** from simulation. Neither replaces the deterministic simulator or static validator.

## Why Local LLM Exists

Local models (via Ollama) support **natural-language mission input** and **human-readable explanations** without sending portfolio demo data to cloud APIs. They are **not** used for magical robot control.

The local LLM is an **assist layer** that produces drafts and text. The ModuBot API validates everything before compilation or simulation.

## Architectural Position

```
User text
    ↓
Local LLM (Ollama) ──draft──▶ MissionIntentDraft
                                    ↓
                              API Zod validation
                                    ↓
                              MissionIntent (trusted)
                                    ↓
                              Compiler → Validator → Sim
```

Same pattern applies to instruction critique and patch suggestions. LLM proposes **Instruction Patch** rationale; backend validates and applies.

## Allowed LLM Tasks

| Task                             | Input                                      | Output                                                    | Consumer                                |
| -------------------------------- | ------------------------------------------ | --------------------------------------------------------- | --------------------------------------- |
| **MissionIntent draft**          | `missionText`                              | Structured intent JSON                                    | API parser endpoint                     |
| **Instruction generation**       | Domain context, script, result             | UI / README text                                          | Web UI                                  |
| **Failed-run explanation**       | Mission, script, result, telemetry summary | Human-readable diagnosis                                  | Web UI                                  |
| **Script critique**              | Failed run context                         | Constrained patch suggestions                             | Optimizer (via API)                     |
| **Instruction patch suggestion** | Training history, failed run context       | Constrained `InstructionPatch` or `ScriptPatchSuggestion` | EPIC-07/08 apply; EPIC-14 LLM rationale |
| **Demo text generation**         | Training session                           | Markdown report snippet                                   | GitHub README / export                  |

All structured outputs must conform to predefined JSON schemas validated by the API.

## Forbidden LLM Tasks

Local LLM **must not**:

| Forbidden                        | Reason                                                          |
| -------------------------------- | --------------------------------------------------------------- |
| Directly execute robot commands  | Bypasses compiler and validator                                 |
| Mutate simulation state          | Non-deterministic, untestable                                   |
| Create unknown modules           | Hardware is fixed in MVP; patches target installed modules only |
| Output arbitrary executable code | No generated JavaScript control                                 |
| Skip validation                  | Security and correctness boundary                               |
| Replace trainable controller     | Weight updates belong to EPIC-08 PyTorch policy                 |
| Replace heuristic optimizer      | EPIC-07 proves pipeline before neural training                  |

If an LLM returns invalid data, the API rejects it and surfaces an error to the UI (or falls back to rule-based parser).

## Provider Modes

Environment variable: `LLM_PROVIDER`

| Mode          | Description                       | Use Case                        |
| ------------- | --------------------------------- | ------------------------------- |
| `mock`        | Deterministic canned responses    | CI, offline dev, no GPU         |
| `ollama`      | Direct HTTP to Ollama API         | Simple local inference          |
| `n8n`         | API triggers n8n webhook → Ollama | Multi-step prompts, agent tools |
| `cloud_later` | Reserved placeholder              | Future optional cloud model     |

Default for EPIC-00 baseline: **`mock`**.

### Mode Selection Logic _(EPIC-14 post-MVP)_

```
if LLM_PROVIDER === "mock"     → return fixture intent
if LLM_PROVIDER === "ollama"   → POST OLLAMA_BASE_URL/api/generate
if LLM_PROVIDER === "n8n"      → POST N8N_*_WEBHOOK_URL
if LLM_PROVIDER === "cloud_later" → not implemented
```

## Ollama as Local Runtime

Ollama runs in Docker (`ollama/ollama:latest`) with:

- REST API on port `11434` (`/api/chat`, `/api/generate`)
- Persistent model storage via Docker volume
- Configurable model via `OLLAMA_MODEL`

**Recommended models:**

| Model            | `OLLAMA_MODEL`     | Use case                                              |
| ---------------- | ------------------ | ----------------------------------------------------- |
| Qwen3-Coder-Next | `qwen3-coder-next` | Coding/agentic assist — preferred for structured JSON |
| Qwen3            | `qwen3`            | General open-weight fallback                          |

```bash
LLM_PROVIDER=ollama
OLLAMA_MODEL=qwen3-coder-next
```

Internal compose URL: `http://ollama:11434`  
Host access: `http://localhost:11434`

First-time model pull:

```bash
docker exec -it <ollama-container> ollama pull qwen3-coder-next
# or: docker exec -it <ollama-container> ollama pull qwen3
```

Ollama is invoked by **n8n workflows** (primary) or **API direct client** (fallback/testing).

## Structured Output Contracts

### Mission Parser Contract

**Request:**

```json
{
  "input": {
    "missionText": "Drive 10 meters"
  }
}
```

**Response (draft — untrusted until validated):**

```json
{
  "output": {
    "type": "drive_distance",
    "direction": "forward",
    "distanceMeters": 10,
    "toleranceMeters": 0.2
  }
}
```

### Script Patch Suggestion Contract _(future)_

```json
{
  "output": {
    "suggestions": [
      {
        "commandIndex": 0,
        "field": "speed",
        "suggestedValue": 0.72,
        "rationale": "Slightly increase speed to reduce undershoot"
      }
    ]
  }
}
```

API validates:

- `field` ∈ `{ "speed", "durationMs" }`
- `suggestedValue` within module/robot bounds
- `commandIndex` in range

### Failed Run Explanation Contract _(future)_

```json
{
  "output": {
    "summary": "The car stopped 0.4m short of target.",
    "likelyCause": "Duration too short for requested distance at current speed.",
    "confidence": "medium"
  }
}
```

Text-only output — no executable fields.

## Prompting Guidelines _(EPIC-14 post-MVP)_

1. System prompt lists **allowed intent types** and **JSON schema only**
2. Request JSON-only response, no markdown fences
3. Include robot constraints in context (fixed car, no new modules)
4. Temperature low (0–0.3) for structured tasks
5. Retry with rule-based fallback on parse failure

## Testing Strategy

| Test                    | Provider                            |
| ----------------------- | ----------------------------------- |
| Unit tests              | `mock`                              |
| Schema validation tests | Invalid LLM fixtures                |
| Integration tests       | `mock` or recorded Ollama responses |
| Manual demo             | `n8n` + Ollama                      |

CI must not depend on GPU or Ollama being available.

## Related Documents

- [ai-architecture.md](./ai-architecture.md) — full two-layer AI decision
- [n8n-integration.md](./n8n-integration.md)
- [devops-architecture.md](./devops-architecture.md)
- [architecture.md](./architecture.md)
- [infra/env/.env.example](../infra/env/.env.example)
