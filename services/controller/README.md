# ModuBot Local AI Controller (EPIC-08 / EPIC-09)

Optional **Python + PyTorch** service that proposes bounded instruction patches for the ModuBot training loop. Module-aware architecture with a trainable **motor duration head** (first head). EPIC-09 adds **policy checkpoint lifecycle**, real `/train` updates, and learning evidence fields. Does **not** execute robot commands, run simulation, or call the TypeScript API.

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

| Variable                         | Default                             | Purpose                                                     |
| -------------------------------- | ----------------------------------- | ----------------------------------------------------------- |
| `MODUBOT_CONTROLLER_HOST`        | `127.0.0.1`                         | Bind host                                                   |
| `MODUBOT_CONTROLLER_PORT`        | `8081`                              | Bind port                                                   |
| `MODUBOT_POLICY_STATE_DIR`       | `services/controller/.local/policy` | Checkpoint + metadata (gitignored)                          |
| `MODUBOT_EXPERIENCE_LOG_ENABLED` | `1`                                 | Append train summaries to `experiences/train_updates.jsonl` |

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

| Method | Path               | Description                                      |
| ------ | ------------------ | ------------------------------------------------ |
| `GET`  | `/health`          | Liveness + training mode                         |
| `GET`  | `/metadata`        | Policy state: version, checkpoint, update counts |
| `GET`  | `/learning/status` | Read-only learning progress + last JSONL entry   |
| `POST` | `/suggest`         | Context → proposal + `policyVersionUsed`         |
| `POST` | `/train`           | Experiences → checkpoint lifecycle fields        |

`GET /metadata` returns `policyVersion`, `checkpointId`, `checkpointPath`, `updateCount`, `totalExperienceCount`, `lastUpdatedAt`, `lastRewardMean`, `lastLossValue`, `activePolicyHeadId`, `trainingSteps`, `checkpointLoaded`.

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

### Reset policy store (dev / tests only)

There is **no HTTP reset endpoint**. Tests and local dev use the Python helper to rebind the in-process store (does not delete files on disk):

```python
from modubot_controller.policy.store import reset_policy_store
from pathlib import Path

reset_policy_store(Path("services/controller/.local/policy"))  # fresh store for that dir
```

To wipe checkpoints manually, remove files under `MODUBOT_POLICY_STATE_DIR` (or the Docker volume `controller_policy_data`).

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
