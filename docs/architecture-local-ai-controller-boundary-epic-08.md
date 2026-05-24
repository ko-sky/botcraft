# EPIC-08 Stream A — Local AI Controller Boundary

> **Stream A** · Module-Aware Local AI Controller · Last updated: 2026-05-24  
> **Status:** DONE (boundary + full EPIC-08 integration — see [reports/EPIC-08.md](./reports/EPIC-08.md))

## Purpose

Fix the **architectural boundary** for the optional local AI controller before implementing the Python/PyTorch service (Stream B+).

The controller is an **external advisor**. It proposes bounded instruction patches. The backend owns apply, DSL validation, simulation, scoring, and best-known selection.

**Heuristic optimizer remains the default baseline.** `local_ai` is opt-in only.

---

## Responsibility Split

```
┌─────────────────────────────────────────────────────────────────┐
│  Local AI Controller (future Python service — Stream B+)         │
│    · receives trusted session context snapshot                     │
│    · returns UNTRUSTED bounded patch proposal                      │
│    · does NOT apply patches, validate DSL, or run simulation     │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTP (Stream B)
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  Backend (@modubot/training + @modubot/api)                        │
│    · buildLocalAiControllerContext() — trusted input             │
│    · validateLocalAiControllerProposal() — reject untrusted out  │
│    · apply patch → @modubot/dsl validate → @modubot/sim          │
│    · score run → select best known instruction                   │
└─────────────────────────────────────────────────────────────────┘
```

### AI controller MUST

| Requirement            | Detail                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Accept session context | Robot modules, mission, current candidate, version history, applied patches, latest metrics/telemetry               |
| Respect module graph   | Patch only installed modules; fields allowed per module type                                                        |
| Return bounded patches | `InstructionPatchChange[]` — module-scoped parameter deltas                                                         |
| Provide traceability   | `policyHeadId`, `confidence`, `rationale`, `patchSource: ai_controller`, optional `controllerVersion` / `requestId` |
| Support no-op          | `outcome: no_proposal` when no safe patch is available                                                              |

### AI controller MUST NOT

| Forbidden                    | Reason                                                    |
| ---------------------------- | --------------------------------------------------------- |
| Apply patches                | Backend owns merge + provenance                           |
| Return executable scripts    | No `script`, `commands`, `moduleScript`, `executableCode` |
| Bypass DSL validation        | Validator runs after every apply                          |
| Run simulation               | Simulation proves outcome                                 |
| Execute robot commands       | No direct motor ticks or sim control                      |
| Replace heuristic by default | Opt-in strategy only                                      |

---

## Code Artifacts (Stream A)

| Path                                                         | Role                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------- |
| `packages/training/src/localAi/constants.ts`                 | Strategy id, policy head ids, forbidden proposal keys   |
| `packages/training/src/localAi/boundary/schemas.ts`          | Zod contracts: context, proposal, rejection, failure    |
| `packages/training/src/localAi/boundary/buildContext.ts`     | `buildLocalAiControllerContext()` from training session |
| `packages/training/src/localAi/boundary/validateProposal.ts` | Untrusted proposal validation + module capability refs  |
| `packages/training/src/localAi/boundary/failure.ts`          | Failure/fallback representation for Stream B wiring     |
| `packages/training/src/localAi/boundary/boundary.test.ts`    | Boundary unit tests                                     |

---

## Controller Input — `LocalAiControllerContext`

Trusted snapshot assembled by the backend after each training run:

| Field                     | Content                                                         |
| ------------------------- | --------------------------------------------------------------- |
| `sessionId`, `sourceText` | Training session identity                                       |
| `robot`                   | Full `RobotDefinition` — installed modules                      |
| `mission`                 | `MissionIntent` (e.g. drive distance target)                    |
| `currentCandidate`        | Active instruction candidate (`ModuleScript` wrapper)           |
| `instructionSession`      | Version history + best-known instruction                        |
| `appliedPatches`          | Patches already tried this session                              |
| `latestRun`               | Metrics, score, telemetry summary from last simulation          |
| `patchSequence`           | Monotonic patch attempt index                                   |
| `activePolicyHead`        | e.g. `motor_duration_v1` (first head; architecture allows more) |
| `moduleCapabilities`      | Per-module patchable fields derived from robot                  |
| `observations`            | Optional closed-loop hooks (empty in open-loop MVP)             |

---

## Controller Output — `LocalAiControllerProposal` (untrusted)

| Field          | Constraint                                                              |
| -------------- | ----------------------------------------------------------------------- |
| `outcome`      | `proposal` \| `no_proposal` \| `error`                                  |
| `policyHeadId` | Must match context `activePolicyHead`                                   |
| `patchSource`  | Always `"ai_controller"`                                                |
| `strategyId`   | e.g. `local_ai_controller_v1`                                           |
| `confidence`   | 0–1                                                                     |
| `rationale`    | Human-readable trace (required)                                         |
| `changes`      | Bounded `InstructionPatchChange[]`; empty unless `outcome === proposal` |
| `.strict()`    | Rejects extra keys at schema parse time                                 |

**Not included:** full scripts, arbitrary code, command lists.

---

## Rejection Rules — `validateLocalAiControllerProposal()`

All AI output is **untrusted**. Backend rejects before apply:

| Code                                 | Trigger                                                      |
| ------------------------------------ | ------------------------------------------------------------ |
| `schema_invalid`                     | Zod parse failure or strict-mode extra keys                  |
| `forbidden_field`                    | Top-level executable artifact keys (`script`, `commands`, …) |
| `patch_source_mismatch`              | `patchSource !== ai_controller`                              |
| `policy_head_mismatch`               | Head id differs from session active head                     |
| `empty_proposal_with_changes`        | `outcome: proposal` with zero changes                        |
| `non_empty_proposal_without_changes` | `no_proposal` / `error` with changes                         |
| `unknown_module`                     | `moduleId` not on robot or not patchable                     |
| `field_not_allowed_for_module`       | e.g. `durationMs` on battery module                          |
| `no_matching_command`                | No ROTATE command for module in current candidate            |
| `previous_value_mismatch`            | Proposal `previousValue` ≠ current candidate value           |
| `value_out_of_bounds`                | Speed > `maxSpeed`, duration below minimum                   |

Rejected proposals do **not** reach DSL apply or simulation.

---

## Failure & Fallback — `LocalAiControllerFailure`

When the controller service is unavailable or returns invalid data (Stream B+ wiring):

| `reason`              | Meaning                                         |
| --------------------- | ----------------------------------------------- |
| `service_unavailable` | Controller process down                         |
| `request_timeout`     | HTTP timeout                                    |
| `invalid_response`    | Non-JSON or schema failure at transport layer   |
| `proposal_rejected`   | Passed transport but failed boundary validation |
| `not_configured`      | AI strategy requested but not enabled           |
| `not_implemented`     | Placeholder until Stream B                      |

| `fallback`   | Behavior (Stream B+)                                            |
| ------------ | --------------------------------------------------------------- |
| `skip_patch` | Skip patch for this iteration; continue loop or stop per config |
| `no_op`      | Alias for skip in MVP                                           |

**Stream A does not wire fallback into `runTrainingLoop`.** Heuristic path is unchanged.

---

## Module-Aware Design (not duration-only)

| Concept                  | MVP (simple_car_v1)                       | Future                                       |
| ------------------------ | ----------------------------------------- | -------------------------------------------- |
| `moduleCapabilities`     | Motors: `durationMs`, `speed`             | Camera, sensor, manipulator fields per audit |
| `activePolicyHead`       | `motor_duration_v1`                       | `motor_speed_v1`, `sensor_scan_v1`, …        |
| `InstructionPatchChange` | Numeric field deltas on `moduleId`        | Same shape; new fields per head              |
| Validation               | Per-module field allowlist + robot bounds | Extended as modules land                     |

First policy head may tune motor duration, but **contracts are module-scoped** — not a single global `durationMs` regressor.

---

## Relationship to EPIC-07.5

| EPIC-07.5 deliverable        | EPIC-08 Stream A use                                            |
| ---------------------------- | --------------------------------------------------------------- |
| `InstructionPatchStrategy`   | Future `local_ai` strategy implements same interface (Stream D) |
| `instructionView` / adapters | Feeds `instructionSession` in controller context                |
| `appliedInstructionPatches`  | Included in context — controller sees prior attempts            |
| `localAi` API placeholder    | Extended when service wired (Stream E)                          |
| EPIC-07 regression anchors   | Heuristic path untouched; anchors must stay green               |

---

## Explicitly Not Implemented (Stream A)

- Python `services/controller/` service
- PyTorch / PPO training
- HTTP client to controller
- `local_ai` patch strategy in `runTrainingLoop`
- API route changes beyond existing placeholder
- Web UI for AI strategy
- Docker / Ollama / n8n
- Closed-loop runtime

---

## Follow-up — Stream B (Controller Service Skeleton) — DONE

Implemented in `services/controller/`:

| Deliverable        | Path                                                                           |
| ------------------ | ------------------------------------------------------------------------------ |
| FastAPI app        | `src/modubot_controller/app.py` — `/health`, `/metadata`, `/suggest`, `/train` |
| Pydantic models    | `src/modubot_controller/models.py` — aligned with Stream A boundary            |
| Deterministic stub | `src/modubot_controller/stub_policy.py` — motor duration scale on undershoot   |
| Sample context     | `examples/sample_context.json`                                                 |
| Tests              | `tests/test_api.py`                                                            |
| Local smoke        | `scripts/smoke.sh`                                                             |
| Run instructions   | `README.md`                                                                    |

**Not wired:** `apps/api`, Docker Compose, PyTorch, CI.

---

## Follow-up — Stream C (Experience & Reward Preparation) — DONE

Implemented in `packages/training/src/experience/`:

| Deliverable        | Path                                                                      |
| ------------------ | ------------------------------------------------------------------------- |
| Experience schemas | `schemas.ts` — `InstructionUpdateExperience`, reward components           |
| Reward calculator  | `computeInstructionUpdateReward.ts` — physical outcome, not HTTP          |
| Experience builder | `buildInstructionUpdateExperience.ts` — candidate → patch → outcome       |
| Learning summary   | `buildLearningSummary.ts` — compact telemetry for controller              |
| Additive view      | `buildTrainingExperienceView()` in `instruction/trainingCompatibility.ts` |
| Tests              | `experience.test.ts`                                                      |

Reward components: success band bonus, error delta (asymmetric worsening penalty), invalid patch penalty, duration/energy costs, stability bonus.

**Not wired:** `runTrainingLoop` unchanged, no API routes, no Python `/train` payload yet.

---

## Follow-up — Stream D (Module-Aware Policy Baseline) — DONE

Implemented in `services/controller/src/modubot_controller/policy/`:

| Deliverable               | Path                                                        |
| ------------------------- | ----------------------------------------------------------- |
| Module Instruction Policy | `network.py` — shared trunk + `motor_duration_v1` head      |
| Feature extraction        | `features.py` — module-aware 10-dim context vector          |
| Policy store              | `store.py` — suggest, train, checkpoint to `.local/policy/` |
| Bounded proposals         | `proposal.py` — `InstructionPatchChange[]` only             |
| PyTorch CPU baseline      | reward-weighted MSE + momentum fallback (not PPO)           |

**Not wired:** `apps/api`, Docker, Web UI.

---

## Follow-up — Stream E (API Integration: local_ai Strategy)

1. HTTP client in `@modubot/training` calling controller `/suggest`
2. Register `local_ai` `InstructionPatchStrategy` behind feature flag
3. Map `InstructionUpdateExperience` → `/train` after sessions
4. Extend `localAi` API placeholder when controller enabled
5. Heuristic remains default; EPIC-07 anchors must stay green

---

## Related Documents

- [ai-architecture.md](./ai-architecture.md) — Level A/B/C, multi-head policy vision
- [architecture-migration-epic-07.5.md](./architecture-migration-epic-07.5.md) — EPIC-07 frozen contract
- [module-capability-audit-epic-07.5.md](./module-capability-audit-epic-07.5.md) — MVP module inventory
- [reports/EPIC-07.5.md](./reports/EPIC-07.5.md) — handoff to EPIC-08
