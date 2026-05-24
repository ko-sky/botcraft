# n8n Workflows — ModuBot AI

This folder contains exported n8n workflow JSON files used by ModuBot AI for LLM orchestration.

Workflows are **not** simulation runtimes. All structured outputs must be validated by the ModuBot API before use.

## Planned Workflow Files

| File                                  | Purpose                                           | EPIC    |
| ------------------------------------- | ------------------------------------------------- | ------- |
| `mission-parser.workflow.json`        | Convert natural language to `MissionIntent` draft | EPIC-05 |
| `script-critic.workflow.json`         | Analyze failed runs; suggest constrained patches  | EPIC-07 |
| `instruction-generator.workflow.json` | Generate human-readable instructions for UI       | EPIC-08 |
| `demo-report-generator.workflow.json` | Produce markdown training session report          | EPIC-10 |

Files will be added as workflows are implemented and tested. Until then, this README defines the contract.

## Import / Export Convention

### Export from n8n UI

1. Open workflow in n8n (`http://localhost:5678`)
2. **Workflow menu → Download**
3. Save as `<workflow-name>.workflow.json` in this directory
4. Remove credentials and secrets before commit
5. Update this README if input/output schema changes

### Import into n8n

1. **Workflow menu → Import from File**
2. Select JSON from this folder
3. Configure Ollama credentials pointing to `http://ollama:11434`
4. Activate workflow and note webhook path
5. Align webhook URLs with `infra/env/.env.example`

### Naming

- File name: kebab-case with `.workflow.json` suffix
- Webhook path: `/webhook/modubot/<workflow-name>`

## Workflow Contract Template

Each workflow document must define:

### 1. Input Schema

JSON Schema or TypeScript-like description of webhook payload.

**Example (Mission Parser):**

```json
{
  "missionText": "string (required)"
}
```

### 2. Output Schema

Structured response shape. Mark fields as **untrusted** until API validation.

**Example:**

```json
{
  "type": "drive_distance",
  "direction": "forward | backward",
  "distanceMeters": "number",
  "toleranceMeters": "number"
}
```

### 3. Example Request

```json
{
  "missionText": "Drive 10 meters"
}
```

### 4. Example Response

```json
{
  "type": "drive_distance",
  "direction": "forward",
  "distanceMeters": 10,
  "toleranceMeters": 0.2
}
```

### 5. Validation Notes

- Which API Zod schema validates the output
- Fields stripped or rejected on strict validation
- Maximum string lengths and numeric bounds

### 6. Failure Behavior

| Condition      | n8n action                              | API action                     |
| -------------- | --------------------------------------- | ------------------------------ |
| Ollama timeout | Error branch, return `{ error: "..." }` | 503 or fallback parser         |
| Invalid JSON   | Return raw text in error field          | Validation fail → user message |
| Partial fields | Return best-effort JSON                 | Zod reject → user message      |

## API Validation Rule

> **Every workflow output is untrusted external input.**

Before any workflow result affects robot behavior:

1. API receives n8n webhook response
2. API parses with Zod schema (`MissionIntent`, `ScriptPatchSuggestion[]`, etc.)
3. On success → proceed to compile / simulate / display
4. On failure → return structured error; never execute partial scripts

n8n must not call simulation endpoints in unattended loops without API-side guardrails.

## Related Documents

- [docs/n8n-integration.md](../../docs/n8n-integration.md)
- [docs/local-llm-strategy.md](../../docs/local-llm-strategy.md)
- [docs/devops-architecture.md](../../docs/devops-architecture.md)
