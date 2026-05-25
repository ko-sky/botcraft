# EPIC-09 — Self-Learning Controller Loop

> **Status:** **DONE** (Streams A–I) · Last updated: 2026-05-24  
> Completion report: [reports/EPIC-09.md](./reports/EPIC-09.md)

## Goal

Turn EPIC-08 `local_ai` from an **optional patch advisor** into a **verifiable self-learning loop**:

```
experience → train → policy checkpoint → next session uses updated weights → learning evidence visible in API/UI
```

**Heuristic remains default.** EPIC-07 regression anchor must not break.

## What exists today (EPIC-08)

```
POST /training/run
  → heuristic or local_ai strategy
  → controller POST /suggest
  → backend validates patch
  → simulation proves result
  → best run selected
  → experiences sent to POST /train (optional)
```

This proves the **patch pipeline**, not that the controller **learns across sessions**.

## What “self-learning” means for MVP

Not merely:

- controller service exists
- `/train` endpoint returns `accepted`

But **measurable evidence** that controller behavior changes after training:

| Criterion                      | Meaning                                                       |
| ------------------------------ | ------------------------------------------------------------- |
| `policyVersion`                | Version before and after `/train`                             |
| `checkpointId`                 | Identifier of persisted policy state                          |
| `trainUpdateApplied`           | Weight update was applied (not skipped/failed)                |
| `experienceCount`              | Experiences submitted to `/train`                             |
| `rewardTrend`                  | Reward signal from session experiences                        |
| `nextSuggestUsesUpdatedPolicy` | Next `/suggest` reads checkpoint with updated `policyVersion` |

Stream A defines schemas and acceptance helpers. Later streams wire API/UI and cross-session tests.

## Non-goals (EPIC-09 overall)

| Not in EPIC-09          | Deferred to                            |
| ----------------------- | -------------------------------------- |
| 2D world / target point | EPIC-10                                |
| Canvas / PixiJS map UI  | EPIC-11                                |
| Ollama / LLM critic     | Post-MVP                               |
| Full PPO / Gymnasium    | Later — need verifiable baseline first |
| Real sensors / camera   | EPIC-13 hooks only                     |
| Robot constructor       | Out of scope                           |
| DB persistence          | Checkpoint store sufficient            |

## EPIC-07 regression contract (frozen)

Must remain unchanged when heuristic is default:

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

Self-learning evidence applies **only** when `trainingStrategy: local_ai` is explicitly selected.

### EPIC-09.1 — physical outcome vs learning evidence

EPIC-09 acceptance proves **checkpoint reuse across sessions**. EPIC-09.1 adds **functional acceptance** for the baseline `drive 10 meters` mission:

| Evidence type    | Proves                                     | Visible as                                                                |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------- |
| Learning         | Controller trained and checkpoint advanced | `localAi.learning`, `localAi.controller`                                  |
| Physical outcome | Best known instruction reached tolerance   | `bestRun.missionStatus`, `improvementSummary.reachedTarget`, `stopReason` |

Do not treat `policyVersion` increment or `updateApplied: true` as mission success. Recovery paths (`fallbackToHeuristic`, `physical_bracket_recovery`, heuristic optimizer) must be visible when they rescue a failed AI patch.

Tests: `apps/api/src/regression/epic091FunctionalAcceptance.test.ts`.

## Acceptance flow (target — later streams)

```
Session N (local_ai):
  metadata.policyVersion = V_before
  → training attempts + experiences
  → POST /train
  → policyVersion = V_after (V_after > V_before when update applied)
  → checkpoint saved (checkpointId)
  → API returns LocalAiLearningEvidence

Session N+1 (local_ai):
  → POST /suggest uses checkpoint at V_after
  → nextSuggestUsesUpdatedPolicy = true
```

## Code artifacts (Stream A)

| Path                                                             | Role                                 |
| ---------------------------------------------------------------- | ------------------------------------ |
| `docs/self-learning-controller-loop-epic-09.md`                  | This document                        |
| `packages/training/src/localAi/learning/evidenceSchemas.ts`      | Zod schemas: learning evidence types |
| `packages/training/src/localAi/learning/evaluateSelfLearning.ts` | Acceptance criteria evaluator        |
| `packages/training/src/localAi/learning/evidenceSchemas.test.ts` | Schema + acceptance tests            |

### TypeScript contracts

| Type                          | Purpose                                                                   |
| ----------------------------- | ------------------------------------------------------------------------- |
| `PolicyVersionInfo`           | `before` / `after` / `changed`                                            |
| `ControllerCheckpointInfo`    | `checkpointId`, `saved`, `policyVersion`                                  |
| `TrainUpdateSummary`          | `trainUpdateApplied`, `experienceCount`, `status`, optional `rewardTrend` |
| `LocalAiLearningEvidence`     | Full learning evidence bundle for API/UI                                  |
| `SelfLearningCriterionResult` | Per-criterion pass/fail for tests and UI                                  |

Stream A does **not** add `learningEvidence` to `POST /training/run` response yet — that is Stream C+.

## Stream B — Controller Policy State & Checkpoint Lifecycle (DONE)

Controller (`services/controller`) now exposes explicit policy lifecycle:

```
load checkpoint → suggest using version N → train → save checkpoint N+1 → next suggest uses N+1
```

| Field                  | GET /metadata | POST /suggest       | POST /train                 |
| ---------------------- | ------------- | ------------------- | --------------------------- |
| `policyVersion`        | yes           | `policyVersionUsed` | `policyVersionBefore/After` |
| `checkpointId`         | yes           | `checkpointIdUsed`  | `checkpointIdBefore/After`  |
| `checkpointPath`       | yes           | —                   | —                           |
| `updateCount`          | yes           | —                   | via `updateApplied`         |
| `totalExperienceCount` | yes           | —                   | `experienceCount`           |
| `lastUpdatedAt`        | yes           | —                   | —                           |
| `lastRewardMean`       | yes           | —                   | `rewardMean`                |
| `activePolicyHeadId`   | yes           | yes                 | `policyHeadId`              |

Checkpoint persists to local filesystem / Docker volume only — no DB.

## Stream C — Real Train Update Semantics (DONE)

`services/controller/src/modubot_controller/policy/train_update.py` implements **reward-weighted supervised update**:

- Resolve features from experience or last `/suggest` cache
- Compute bounded `motor_duration_v1` target (`proposedScale` / `heuristicScaleHint`)
- Weight MSE loss by `max(|reward|, 0.1)`
- Single Adam optimizer step; checkpoint saved only when parameter delta > 0

Deterministic test mode: `MODUBOT_POLICY_DETERMINISTIC=1` (fixed seed, stable init — tests only).

## Related documents

- [reports/EPIC-09.md](./reports/EPIC-09.md) — completion report (Streams A–I)
- [architecture-local-ai-controller-boundary-epic-08.md](./architecture-local-ai-controller-boundary-epic-08.md) — EPIC-08 controller boundary
- [reports/EPIC-08.md](./reports/EPIC-08.md) — EPIC-08 completion report
- [development-plan.md](./development-plan.md) — EPIC-10+ roadmap
