# ModuBot AI — n8n Integration

> **EPIC-00.13** · Workflow automation boundaries · Last updated: 2026-05-23

## Role of n8n

n8n is **not** the simulation runtime. It is a **workflow automation layer** with AI capabilities, responsible for orchestrating LLM calls around the ModuBot system.

Official positioning: n8n is a workflow automation tool; its AI Agent node integrates with connected tools and APIs rather than replacing backend logic.

```
ModuBot API  = validation · simulation · scoring · persistence (source of truth)
n8n          = LLM orchestration · prompts · multi-step AI flows
Ollama       = local model inference
```

## Core Constraint

> **n8n output is always treated as untrusted external input.**

Every n8n webhook response must pass through **API Zod schema validation** before:

- Storing as `MissionIntent`
- Applying script patches
- Displaying structured data in UI (text explanations may render after sanitization)

```
API → n8n webhook → Ollama / local LLM → n8n response → API validation → domain action
```

n8n **must not** bypass API validation or execute arbitrary robot commands.

## API ↔ n8n Interaction

### Outbound (API → n8n)

The API calls n8n webhook URLs configured in environment:

| Webhook env var                         | Workflow              |
| --------------------------------------- | --------------------- |
| `N8N_MISSION_PARSER_WEBHOOK_URL`        | Mission Parser        |
| `N8N_SCRIPT_CRITIC_WEBHOOK_URL`         | Failed Run Critic     |
| `N8N_INSTRUCTION_GENERATOR_WEBHOOK_URL` | Instruction Generator |

_(Demo Report Generator webhook TBD in EPIC-12.)_

### Inbound (n8n → API)

n8n may call API endpoints as **tools** in AI Agent nodes, for example:

- `GET /robots/:id` — fetch robot definition for prompt context
- `POST /validate/script` — check patch before suggesting to user
- `POST /simulate` — never auto-chained without user action in MVP

Tool calls do not replace validation inside the API handler.

## Planned Workflows

Workflow JSON exports will live in `infra/n8n/workflows/`. See [README](../infra/n8n/workflows/README.md).

---

### Workflow 1 — Mission Parser

|             |                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Trigger** | Webhook from API                                                                                                         |
| **Input**   | `{ missionText: string }`                                                                                                |
| **Steps**   | 1. Receive webhook 2. Build prompt with allowed intent schema 3. Call Ollama 4. Parse JSON from response 5. Return draft |
| **Output**  | `MissionIntentDraft`                                                                                                     |

**Example request:**

```json
{
  "missionText": "Drive 10 meters"
}
```

**Example response (untrusted):**

```json
{
  "type": "drive_distance",
  "direction": "forward",
  "distanceMeters": 10,
  "toleranceMeters": 0.2
}
```

API validates with `MissionIntentSchema` before returning to web.

---

### Workflow 2 — Failed Run Critic

|             |                                                                                    |
| ----------- | ---------------------------------------------------------------------------------- |
| **Trigger** | Webhook from API after failed simulation                                           |
| **Input**   | `{ mission, script, simulationResult, telemetrySummary }`                          |
| **Steps**   | 1. Analyze failure 2. Explain likely cause 3. Suggest constrained patch candidates |
| **Output**  | `{ explanation: string, suggestions: ScriptPatchSuggestion[] }`                    |

Suggestions are **candidates only**. Optimizer applies them through validated mutation API.

---

### Workflow 3 — Instruction Generator

|             |                                                                    |
| ----------- | ------------------------------------------------------------------ |
| **Trigger** | Webhook from API (on demand)                                       |
| **Input**   | `{ domainModelSummary, script, simulationResult }`                 |
| **Steps**   | 1. Build pedagogical prompt 2. Call Ollama 3. Return markdown text |
| **Output**  | `{ instructionMarkdown: string }`                                  |

Free text — no structured robot commands.

---

### Workflow 4 — Demo Report Generator _(EPIC-12)_

|             |                                                                          |
| ----------- | ------------------------------------------------------------------------ |
| **Trigger** | Webhook or manual                                                        |
| **Input**   | `{ trainingSessionHistory: TrainingRun[] }`                              |
| **Steps**   | 1. Summarize run progression 2. Highlight best script 3. Format markdown |
| **Output**  | `{ reportMarkdown: string }`                                             |

Used for GitHub portfolio README and demo export.

---

## Workflow Development Workflow

1. Author workflow in n8n UI (`http://localhost:5678`)
2. Test with mock API payloads
3. Export as JSON to `infra/n8n/workflows/<name>.workflow.json`
4. Document input/output schema in workflow README
5. Commit exported JSON to repo (no secrets in exports)

## Failure Behavior

| Failure               | API behavior                                                                |
| --------------------- | --------------------------------------------------------------------------- |
| n8n unreachable       | Return 503; UI shows error; optional rule-based parser fallback for mission |
| Ollama timeout        | n8n error branch; API returns partial failure message                       |
| Invalid JSON from LLM | API validation fails; user sees parse error                                 |
| Out-of-schema fields  | Stripped or rejected by Zod strict mode                                     |

Never silently accept malformed LLM output.

## Security Notes

- Webhooks use internal Docker network URLs in compose
- For public deploy: add authentication on n8n webhooks and API
- Do not expose n8n editor to internet without auth
- `N8N_BASIC_AUTH_ACTIVE` for local hardening when needed

## n8n vs API Responsibility Matrix

| Concern                     | Owner                                   |
| --------------------------- | --------------------------------------- |
| MissionIntent schema        | API (`packages/domain`)                 |
| Mission text → intent draft | n8n + Ollama                            |
| Intent validation           | API                                     |
| Script compilation          | API                                     |
| Static validation           | API                                     |
| Simulation                  | API (`packages/sim`)                    |
| Scoring                     | API (`packages/training`)               |
| Optimizer mutations         | API (EPIC-07 heuristic; EPIC-08 policy) |
| Human explanations          | n8n + Ollama                            |
| Run persistence             | API _(future DB)_                       |

## Related Documents

- [ai-architecture.md](./ai-architecture.md) — two-layer AI boundaries
- [devops-architecture.md](./devops-architecture.md)
- [local-llm-strategy.md](./local-llm-strategy.md)
- [architecture.md](./architecture.md)
- [infra/n8n/workflows/README.md](../infra/n8n/workflows/README.md)
