# ModuBot Local AI Controller (EPIC-08 / EPIC-09)

Optional **Python + PyTorch** service that proposes bounded instruction patches for the ModuBot training loop. Module-aware architecture with a trainable **motor duration head** (first head). EPIC-09 adds **policy checkpoint lifecycle**, real `/train` updates, and learning evidence fields. **EPIC-10** product semantics: **`POST /suggest`** serves **Run** (inference-only, no checkpoint mutation); **`POST /train`** serves **Train** (learning). Does **not** execute robot commands, run simulation, or call the TypeScript API.

## Requirements

- Python **3.11+**
- CPU only — no GPU, no external model downloads

## Quick start

```bash
cd services/controller

python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"

# Run server (default http://127.0.0.1:8081)
python -m modubot_controller.main
```

Environment overrides:

| Variable                         | Default                             | Purpose                                                      |
| -------------------------------- | ----------------------------------- | ------------------------------------------------------------ |
| `MODUBOT_CONTROLLER_HOST`        | `127.0.0.1`                         | Bind host                                                    |
| `MODUBOT_CONTROLLER_PORT`        | `8081`                              | Bind port                                                    |
| `MODUBOT_POLICY_STATE_DIR`       | `services/controller/.local/policy` | Checkpoint + metadata (gitignored)                           |
| `MODUBOT_EXPERIENCE_LOG_ENABLED` | `1`                                 | Append train summaries to `experiences/train_updates.jsonl`  |
| `MODUBOT_ENABLE_DEV_RESET`       | _(unset / false)_                   | Enable dev-only `POST /learning/reset` (never in production) |

## Architecture — Module Instruction Policy

```
LocalAiControllerContext
        │
        ▼
  feature extraction (module-aware: motor ratio, capabilities, metrics)
        │
        ▼
  shared trunk (MLP)
        │
        ▼
  motor_duration_v1 head  →  bounded duration scale  →  InstructionPatchChange[]
```

Future heads (speed, camera, …) plug into `ModuleInstructionPolicy.heads` without changing the HTTP boundary.

## Endpoints

| Method | Path               | Mode          | Description                                                         |
| ------ | ------------------ | ------------- | ------------------------------------------------------------------- |
| `GET`  | `/health`          | read-only     | Liveness + training mode                                            |
| `GET`  | `/metadata`        | read-only     | Policy state: version, checkpoint, update counts, `isBaseline`      |
| `GET`  | `/learning/status` | read-only     | Learning progress + last JSONL entry + checkpoint flags             |
| `POST` | `/learning/reset`  | mutate        | **Dev only** — archive checkpoint, reset to baseline                |
| `POST` | `/suggest`         | **inference** | Context → proposal; **never** updates weights or checkpoints        |
| `POST` | `/train`           | **learning**  | Experiences → checkpoint lifecycle; **only** mutating learning path |

### Inference vs training (EPIC-10 Stream C)

| Path            | Mutates policy?               | Weight update? | `policyVersion` bump? | Checkpoint write? |
| --------------- | ----------------------------- | -------------- | --------------------- | ----------------- |
| `POST /suggest` | **No**                        | No             | No                    | No                |
| `POST /train`   | **Yes** (when update applied) | Yes            | Yes                   | Yes               |

**Run flow (API `POST /ai/run`):** API calls `/metadata` → `/suggest` → simulation. Controller `/suggest` is read-only; response includes `inferenceOnly: true`, `trainingPerformed: false`, and `policyMetadata` snapshot.

**Train flow (API `POST /ai/train`):** API loops `/suggest` (inference per attempt) then `POST /train` with experiences. Only `/train` increments `trainingSteps`, may bump `policyVersion`, and persists `module_policy.pt`.

`/suggest` may cache feature vectors in memory for the next `/train` on the same session — this does **not** change persisted metadata. The controller verifies metadata before/after each suggest and returns 500 if an invariant is violated.

Suggest request accepts optional `inferenceOnly: true` (default). Response fields:

- `policyVersionUsed`, `checkpointIdUsed` — checkpoint used for the proposal
- `policyMetadata` — full snapshot: `policyVersion`, `checkpointId`, `trainingSteps`, `updateCount`, `checkpointLoaded`, `isBaseline`, `lastUpdatedAt`, `lastRewardMean`, `lastLossValue`
- `trainingPerformed: false` — always false for `/suggest`

`GET /metadata` returns `policyVersion`, `checkpointId`, `checkpointPath`, `updateCount`, `totalExperienceCount`, `lastUpdatedAt`, `lastRewardMean`, `lastLossValue`, `activePolicyHeadId`, `trainingSteps`, `checkpointLoaded`, `isBaseline`.

`GET /learning/status` adds `checkpointLoaded`, `isBaseline`, `trainingSteps`, `lastAcceptedScale` (from the last applied train update when available), and `lastTrainUpdate` JSONL summary.

Successful train updates append a compact summary to `MODUBOT_POLICY_STATE_DIR/experiences/train_updates.jsonl` (gitignored). Set `MODUBOT_EXPERIENCE_LOG_ENABLED=0` to disable file writes.

### Suggest

```bash
curl -s http://127.0.0.1:8081/suggest \
  -H "Content-Type: application/json" \
  -d @examples/sample_context.json | python -m json.tool
```

Uses current PyTorch policy state. Falls back to heuristic scale when checkpoint is missing on first run.

### Train / update

```bash
curl -s http://127.0.0.1:8081/train \
  -H "Content-Type: application/json" \
  -d '{
    "experiences": [
      {
        "sessionId": "sess-smoke",
        "runId": "run-0",
        "reward": -7.168,
        "policyHeadId": "motor_duration_v1",
        "heuristicScaleHint": 3.53
      }
    ]
  }' | python -m json.tool
```

Optional experience fields for richer learning (Stream C alignment):

- `featureVector` — 10-dim context embedding
- `heuristicScaleHint` — supervised nudge target
- `proposedScale` — scale from prior suggest

Checkpoints saved to `MODUBOT_POLICY_STATE_DIR` (gitignored).

**Train response fields** (EPIC-09): `updateApplied`, `policyVersionBefore`, `policyVersionAfter`, `checkpointIdBefore`, `checkpointIdAfter`, `experienceCount`, `rewardMean`, `lossValue`, `skippedReason`, `weightUpdates`, `parameterDeltaNorm`.

### Reset policy state (dev / tests only)

Bad learned weights (e.g. policy v41 repeating unsafe scales) can be recovered without losing the append-only experience log.

#### CLI (recommended for local dev)

```bash
cd services/controller
source .venv/bin/activate

# Archive active checkpoint under .local/policy/archives/ and reset to v0
python -m modubot_controller.tools.reset_policy

# Custom state dir + JSON summary
python -m modubot_controller.tools.reset_policy \
  --state-dir services/controller/.local/policy \
  --json
```

Reset behavior:

- Archives `module_policy.pt` + `metadata.json` to `archives/module_policy_v{N}_{timestamp}.*`
- Deletes active checkpoint files
- Resets `policyVersion`, `updateCount`, and `trainingSteps` to baseline
- **Preserves** `experiences/train_updates.jsonl`

#### HTTP (dev only — hidden when disabled)

```bash
export MODUBOT_ENABLE_DEV_RESET=true
curl -s -X POST http://127.0.0.1:8081/learning/reset | python -m json.tool
```

When `MODUBOT_ENABLE_DEV_RESET` is unset or `false`, `POST /learning/reset` returns **404** (not exposed in production compose).

#### Docker volume wipe (full delete)

From repo root:

```bash
docker compose -f infra/docker-compose.local.yml --profile ai-lab down
docker volume rm robcraft_controller_policy_data
# or: docker volume ls | grep controller_policy
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d controller
```

Volume name in compose: **`controller_policy_data`** (mounted at `/data/policy` inside the controller container).

#### Python helper (in-process tests)

```python
from modubot_controller.policy.store import reset_policy_store
from pathlib import Path

reset_policy_store(Path("services/controller/.local/policy"), wipe_disk=True, archive=True)
```

## Docker (optional ai-lab profile)

Controller runs in Docker only when the **ai-lab** profile is enabled — baseline compose remains **web + api** only.

```bash
# From repo root — optional local AI runtime
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d controller api web

# Smoke (controller + local_ai training via API)
pnpm docker:smoke:ai-lab

# Multi-session learning proof (session 1 train → session 2 uses updated policy)
pnpm docker:smoke:learning
```

Policy checkpoints persist in the named volume `controller_policy_data` (not committed to git). Host dev uses gitignored `services/controller/.local/policy`.

## Tests & smoke

```bash
pytest
bash scripts/smoke.sh   # metadata before/after train, suggest scale change
pnpm docker:smoke:ai-lab      # from repo root, requires ai-lab compose
pnpm docker:smoke:learning    # multi-session checkpoint/version verification
```

**Not part of CI** — TypeScript monorepo gates do not require this service.

## Explicitly not implemented

- PPO / Gymnasium / complex RL
- Ollama / n8n in the local_ai path
- GPU runtime
- Web UI (browser calls `apps/api` only)

## Related

- [EPIC-09 completion report](../../docs/reports/EPIC-09.md) — self-learning loop
- [EPIC-08 boundary doc](../../docs/architecture-local-ai-controller-boundary-epic-08.md)
- `@modubot/training` experience/reward layer (`packages/training/src/experience/`)
- `apps/api` — `POST /training/run` with `trainingStrategy: local_ai`
