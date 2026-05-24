# EPIC-09 — Self-Learning Controller Loop

> **Status:** DONE  
> **Streams:** A (acceptance contract) · B (controller lifecycle) · C (real train update) · D (API learning evidence) · E (multi-session eval) · F (experience log) · G (web evidence panel) · H (regression/safety) · I (final QA & docs)

## Goal

Turn EPIC-08 `local_ai` from an **optional patch advisor** into a **verifiable self-learning loop**:

```
experience → train → policy checkpoint → next session uses updated policy → learning evidence visible in API/UI
```

**Heuristic remains default.** EPIC-07 regression anchor must not break. MVP learning is proven by **policy version + checkpoint reuse**, not by LLM reasoning.

**Principle (unchanged):** AI proposes → backend validates → simulation proves.

---

## Why EPIC-09 exists after EPIC-08

EPIC-08 proved the **patch pipeline**: controller `/suggest` → API validates → DSL → simulate → score → optional `/train`. It did **not** prove that the controller **learns across sessions**.

EPIC-09 closes that gap with:

- Explicit **policyVersion** / **checkpointId** lifecycle on the controller
- Real **weight updates** on `/train` (reward-weighted supervised baseline)
- **Learning evidence** on `POST /training/run` (`localAi.controller`, `localAi.learning`)
- **Multi-session evaluation** harness (session 1 trains → session 2 starts from updated policy)
- **JSONL experience summaries** adjacent to checkpoints (inspectable, no DB)
- **Web Self-Learning Evidence** panel
- **Safety regression** — self-learning must not bypass validation

**Ollama / n8n Engineering Critic** is **post-MVP** — not EPIC-09.

---

## Streams completed

| Stream | Focus                                                                                                    | Status |
| ------ | -------------------------------------------------------------------------------------------------------- | ------ |
| **A**  | Self-learning definition & acceptance contract — Zod schemas, `evaluateSelfLearningAcceptance()`         | DONE   |
| **B**  | Controller policy lifecycle — metadata, checkpoint ids, `/suggest` + `/train` evidence fields            | DONE   |
| **C**  | Real train update — reward-weighted supervised step; `policyVersion` increments only when weights change | DONE   |
| **D**  | API orchestration — `localAi.learning`, `localAi.controller`; train failure non-destructive              | DONE   |
| **E**  | Multi-session evaluation — `runLocalAiLearningEvaluation()`, stateful mock, `docker:smoke:learning`      | DONE   |
| **F**  | Experience log — JSONL under `experiences/train_updates.jsonl`, `/learning/status`                       | DONE   |
| **G**  | Web Self-Learning Evidence panel — policy before→after, fallback, reward/loss                            | DONE   |
| **H**  | Regression & safety — EPIC-07/08 anchors, learning failure modes, corrupt checkpoint                     | DONE   |
| **I**  | Final QA, docs & completion report (this file)                                                           | DONE   |

Spec: [self-learning-controller-loop-epic-09.md](../self-learning-controller-loop-epic-09.md)

---

## Delivered artifacts

### Acceptance contract (Stream A)

| Path                                                             | Purpose                                                    |
| ---------------------------------------------------------------- | ---------------------------------------------------------- |
| `packages/training/src/localAi/learning/evidenceSchemas.ts`      | `LocalAiLearningEvidence`, policy/checkpoint/train schemas |
| `packages/training/src/localAi/learning/evaluateSelfLearning.ts` | `evaluateSelfLearningAcceptance()` — pure, no I/O          |
| `docs/self-learning-controller-loop-epic-09.md`                  | Epic spec + frozen EPIC-07 contract                        |

### Controller lifecycle & train (Streams B, C, F)

| Path                                                                  | Purpose                                                         |
| --------------------------------------------------------------------- | --------------------------------------------------------------- |
| `services/controller/src/modubot_controller/policy/store.py`          | Policy store, checkpoint save/load, corrupt-checkpoint fallback |
| `services/controller/src/modubot_controller/policy/train_update.py`   | Reward-weighted supervised update                               |
| `services/controller/src/modubot_controller/policy/experience_log.py` | JSONL train summaries                                           |
| `services/controller/src/modubot_controller/app.py`                   | `/metadata`, `/learning/status`, `/suggest`, `/train`           |
| `services/controller/tests/test_train_update.py`                      | Train semantics                                                 |
| `services/controller/tests/test_experience_log.py`                    | JSONL append rules                                              |
| `services/controller/tests/test_checkpoint_safety.py`                 | Corrupt checkpoint + invalid train payload                      |

### API learning evidence (Stream D)

| Path                                                   | Purpose                                                                 |
| ------------------------------------------------------ | ----------------------------------------------------------------------- |
| `packages/training/src/localAi/api/sessionEvidence.ts` | `buildLocalAiActiveSessionEvidence()`, session schemas                  |
| `apps/api/src/handlers/trainingRun.ts`                 | `submitLocalAiTraining()` — metadata before train, evidence in response |
| `apps/api/src/contracts/trainingApi.ts`                | Extended `localAi` union                                                |
| `apps/api/src/services/localAiController.ts`           | Extended metadata parsing                                               |

### Multi-session evaluation (Stream E)

| Path                                                                     | Purpose                            |
| ------------------------------------------------------------------------ | ---------------------------------- |
| `packages/training/src/localAi/learning/runLocalAiLearningEvaluation.ts` | Two-session harness                |
| `packages/training/src/localAi/client/statefulMock.ts`                   | Stateful controller mock for tests |
| `apps/api/src/regression/epic09SelfLearning.test.ts`                     | API integration — checkpoint reuse |
| `infra/docker-smoke-learning.sh`                                         | Multi-session learning smoke       |
| `package.json`                                                           | `pnpm docker:smoke:learning`       |

### Web evidence (Stream G)

| Path                                               | Purpose                           |
| -------------------------------------------------- | --------------------------------- |
| `apps/web/src/lib/local-ai-formatters.ts`          | `buildSelfLearningEvidenceView()` |
| `apps/web/src/components/TrainingResultsPanel.tsx` | Self-Learning Evidence section    |
| `apps/web/src/lib/training-api.ts`                 | Extended `localAi` types          |
| `apps/web/src/lib/local-ai-formatters.test.ts`     | View-model tests                  |

### Safety regression (Stream H)

| Path                                                                 | Purpose                             |
| -------------------------------------------------------------------- | ----------------------------------- |
| `apps/api/src/regression/epic09SafetyAnchor.ts`                      | Frozen EPIC-09 invariants           |
| `apps/api/src/regression/epic09Safety.test.ts`                       | Learning + EPIC-07/08 anchors       |
| `packages/training/src/localAi/safety/localAiLearningSafety.test.ts` | Bounded patches after policy update |

---

## How self-learning works

### Single session (`trainingStrategy: local_ai`)

1. Client `POST /training/run` with `trainingStrategy: local_ai` (opt-in).
2. API health-checks controller; fallback or `503` per EPIC-08 rules.
3. Training loop: `/suggest` → validate proposal → apply → **DSL validate** → simulate → score (unchanged safety gate).
4. After loop: build experiences from session → `GET /metadata` (before) → `POST /train` → capture train response.
5. Response includes `localAi.controller` (policyVersionBefore/After, checkpointIds) and `localAi.learning` (trainCalled, updateApplied, experienceCount, rewardMean, …).
6. Train failure → HTTP **200**, simulation result preserved, `trainUpdateStatus: failed`.

### Multi-session proof

1. Session 1: train updates policy → `policyVersionAfter = N`.
2. Session 2: `policyVersionBefore = N`, suggest uses updated checkpoint.
3. Verified by `runLocalAiLearningEvaluation()` and `pnpm docker:smoke:learning`.

### Heuristic baseline

Omit `trainingStrategy` or set `"heuristic"` — identical EPIC-07 behavior; `localAi.reason: not_implemented`.

---

## Policy checkpoint lifecycle

```
policyVersion=0, checkpointId=policy-v0  (fresh / corrupt load fallback)
        │
        ▼
POST /suggest  →  policyVersionUsed, checkpointIdUsed
        │
        ▼
POST /train (valid experiences, parameter delta > 0)
        │
        ▼
policyVersion++, checkpointId=policy-v{N}, module_policy.pt + metadata.json saved
        │
        ▼
experiences/train_updates.jsonl append (compact summary, updateApplied=true only)
        │
        ▼
Next session / suggest reads updated policyVersion
```

**Reset (dev/test):** delete `MODUBOT_POLICY_STATE_DIR` or use pytest `isolated_policy_dir` fixture. Docker: recreate volume `controller_policy_data`.

**Corrupt checkpoint:** `_load()` catches `UnpicklingError` → `checkpointLoaded=false`, baseline policy retained; suggest still returns bounded patches.

---

## API response examples

### Heuristic default (unchanged)

```json
{
  "localAi": {
    "enabled": false,
    "available": false,
    "reason": "not_implemented"
  },
  "trainingStrategy": {
    "id": "drive_distance_duration_v1",
    "patchSource": "heuristic_optimizer"
  }
}
```

### Local AI with learning evidence

```json
{
  "localAi": {
    "enabled": true,
    "available": true,
    "strategy": "local_ai",
    "usedFallback": false,
    "trainUpdateStatus": "accepted_stub",
    "experiencesSubmitted": 1,
    "controller": {
      "policyVersionBefore": 0,
      "policyVersionAfter": 1,
      "checkpointIdBefore": "policy-v0",
      "checkpointIdAfter": "policy-v1"
    },
    "learning": {
      "trainCalled": true,
      "updateApplied": true,
      "experienceCount": 1,
      "rewardMean": 0.42
    }
  }
}
```

### Train failed (simulation still succeeds)

```json
{
  "localAi": {
    "trainUpdateStatus": "failed",
    "learning": {
      "trainCalled": true,
      "updateApplied": false,
      "skippedReason": "train_request_failed"
    }
  },
  "stopReason": "success"
}
```

---

## Web evidence

**TrainingResultsPanel** sections:

| Section                                     | Content                                                                                                               |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Training Summary                            | Runs, patch source, strategy badges                                                                                   |
| Local AI Evidence                           | EPIC-08 controller session metadata                                                                                   |
| **Self-Learning Evidence**                  | Strategy, controller status, policy vN→vM, train update, experience count, reward/loss, checkpoint, next-session hint |
| Run History / Best Instruction / Patch diff | Unchanged EPIC-07/08                                                                                                  |

Heuristic copy: _"Self-learning not used; heuristic baseline selected."_

Web calls **`apps/api` only** — never `services/controller` directly.

---

## Safety guarantees

| Guarantee                      | Enforcement                                                     |
| ------------------------------ | --------------------------------------------------------------- |
| Heuristic default              | Schema default + `epic08Safety.test.ts`, `epic09Safety.test.ts` |
| AI output untrusted            | `validateLocalAiControllerProposal()`                           |
| No executable script from AI   | Forbidden keys; rejected before re-sim                          |
| DSL gate                       | `validateModuleScript()` after every patch                      |
| Invalid patch → no re-sim      | `patch_rejected`, 1 run                                         |
| Train failure non-destructive  | HTTP 200; `learning.updateApplied=false`                        |
| Skipped train → no policy bump | `policyVersionBefore === policyVersionAfter`                    |
| Corrupt checkpoint → baseline  | `pickle.UnpicklingError` → `checkpointLoaded=false`             |
| Bounded patches after learning | Scale clamp + DSL; `localAiLearningSafety.test.ts`              |
| Web → API only                 | `webExecutionBoundary.test.ts`                                  |
| EPIC-07 anchors                | `epic07Anchor.test.ts` + cross-checks in epic08/09 safety       |

---

## Explicitly not implemented

- Ollama / LLM engineering critic (**post-MVP**)
- n8n workflow integration for training path
- Full PPO / Gymnasium / complex RL
- GPU training or GPU in Docker
- 2D world / target missions (**EPIC-10**)
- 2D map training UI (**EPIC-11**)
- Attempt history persistence / DB (**EPIC-12**)
- Real sensors / observation runtime (**EPIC-13**)
- Trajectory export per attempt (deferred to EPIC-10+)
- Controller in TypeScript CI (Python tests local/optional)

---

## Regression anchors

Frozen (heuristic default):

| Metric                     | Anchor                                                            |
| -------------------------- | ----------------------------------------------------------------- |
| Default `trainingStrategy` | `heuristic`                                                       |
| Runs (`drive 10 m`)        | **2**                                                             |
| Initial actual             | ≈ **2.832 m**                                                     |
| Patched `durationMs`       | **49 427**                                                        |
| Best actual                | ≈ **9.999 m**                                                     |
| `stopReason`               | **`success`**                                                     |
| `patchSource`              | **`heuristic_optimizer`**                                         |
| `localAi` (heuristic)      | `{ enabled: false, available: false, reason: "not_implemented" }` |

Test files: `epic07Anchor.test.ts`, `epic08Safety.test.ts`, `epic09Safety.test.ts`.

---

## Validation commands (Stream I — actual results)

Run from repo root on **2026-05-24**:

```bash
pnpm install --frozen-lockfile   # OK (lockfile present)
pnpm build                       # OK — 8 packages + Next.js
pnpm test                        # OK — see counts below
pnpm lint                        # OK — 8 packages
pnpm typecheck                   # OK — 14 tasks
pnpm format:check                # OK — all files pass Prettier
pnpm docker:smoke                # OK — 13 PASS + 1 SKIP (controller running → skip unavailable check)
```

### Test counts

| Package / area               | Result                                    |
| ---------------------------- | ----------------------------------------- |
| `@modubot/training`          | **80** tests passed                       |
| `@modubot/api`               | **83** tests passed                       |
| `@modubot/web`               | **5** tests passed                        |
| Python controller (`pytest`) | **31** passed (local, optional for TS CI) |

### Docker smoke (manual — requires compose)

```bash
# Baseline — web + api only
docker compose -f infra/docker-compose.local.yml up --build -d
pnpm docker:smoke                # OK (see above)

# Optional controller
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d
pnpm docker:smoke:ai-lab         # controller + single local_ai session
pnpm docker:smoke:learning       # multi-session policy/checkpoint verification
```

---

## Definition of Done — EPIC-09

- [x] Controller exposes explicit policy state (policyVersion, checkpointId, updateCount, totalExperienceCount, lastRewardMean, lastLossValue)
- [x] `/train` performs real update; policyVersion increments; checkpoint saved
- [x] `/suggest` returns policyVersionUsed / checkpointIdUsed; post-train suggest uses updated version
- [x] API exposes learning evidence (trainCalled, updateApplied, policy versions, checkpoints, experienceCount, rewardMean, skippedReason)
- [x] Multi-session evaluation — session 2 uses updated policy; tests green
- [x] Web Self-Learning Evidence panel
- [x] Safety intact — validation, bounded patches, train failure non-destructive
- [x] EPIC-07 heuristic anchor green; local_ai opt-in; controller optional in default Docker
- [x] Docs updated (this report + roadmap)
- [x] Validation commands recorded

---

## Handoff — EPIC-10 2D World & Target Mission Model

**Next epic:** move from drive-distance line missions to **2D target-point** missions.

| EPIC-10 should                                                  | Must not                                         |
| --------------------------------------------------------------- | ------------------------------------------------ |
| Add `World2D`, `Pose2D`, `TargetPoint`, `reach_point_2d` intent | Break EPIC-07 `drive_distance` regression        |
| Emit trajectory points + `finalPose` / `distanceToTarget`       | Require Ollama or n8n                            |
| Extend simulation for 2D kinematics                             | Replace heuristic default or ModuleScript format |

EPIC-09 deliverables EPIC-10 can rely on:

- Verifiable self-learning loop with checkpoint reuse
- `POST /training/run` learning evidence for UI/history
- Instruction patch pipeline with DSL validation gate
- EPIC-07/08/09 safety regression suite

**Post-MVP:** Ollama Engineering Critic — Level C LLM reasoning; not required for visual 2D map MVP.

---

## Related documents

- [self-learning-controller-loop-epic-09.md](../self-learning-controller-loop-epic-09.md)
- [architecture-local-ai-controller-boundary-epic-08.md](../architecture-local-ai-controller-boundary-epic-08.md)
- [ai-architecture.md](../ai-architecture.md) — Level A / B1 / B2 / C
- [reports/EPIC-08.md](./EPIC-08.md)
- [services/controller/README.md](../../services/controller/README.md)
