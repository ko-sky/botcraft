# EPIC-10 — 2D Mission Lab: Run vs Train

> **Status:** **DONE** (Streams A–I)  
> **Completed:** 2026-05-24  
> **Streams:** A ✅ · B ✅ · C ✅ · D ✅ · E ✅ · F ✅ · G ✅ · H ✅ · I ✅  
> **Goal:** Graphical 2D mission lab with **Run** (inference) and **Train** (learning); AI-only product mode

Spec: [2d-mission-lab-epic-10.md](../2d-mission-lab-epic-10.md)

---

## Epic summary

EPIC-10 replaces strategy-selection UX with a **2D Mission Lab** where the user clicks a target on a map and chooses **Run** or **Train**.

### Run semantics (product)

| Aspect      | Behavior                                                                             |
| ----------- | ------------------------------------------------------------------------------------ |
| User action | **Run** — one inference attempt                                                      |
| Policy      | Uses **latest AI checkpoint** (`policy.before` metadata)                             |
| Learning    | **No** experience submission, **no** `/train`, **no** weight update                  |
| Response    | `mode: "inference"`, `learning.trainCalled: false`, `policy.before === policy.after` |
| API         | `POST /ai/run` with `targetPoint`                                                    |

### Train semantics (product)

| Aspect      | Behavior                                                                           |
| ----------- | ---------------------------------------------------------------------------------- |
| User action | **Train** — multi-attempt AI loop                                                  |
| Policy      | May **update checkpoint** after `/train`                                           |
| Learning    | Experiences submitted; `policy.after` may increment                                |
| Response    | `mode: "learning"`, full `runs[]`, `localAi.learning`, `policy.trainUpdateApplied` |
| API         | `POST /ai/train` with `targetPoint`, optional `maxRuns`                            |

### AI-only product mode

- No strategy dropdown, no fallback checkbox in product UI
- Internal heuristic / bracket recovery labeled **Safety recovery** in attempt evidence
- Legacy `POST /mission/run`, `POST /training/run` unchanged for regression

---

## Stream A — Product Semantics: Run vs Train

**Status:** DONE

### Goal

Document the product execution model shift:

- **Run** = AI inference with latest checkpoint, no weight update, no `/train`
- **Train** = multi-attempt AI loop + experiences + policy update
- **Heuristic / bracket recovery** = internal safety only; hidden from product UI

### Delivered artifacts

| Path                             | Purpose                                                                  |
| -------------------------------- | ------------------------------------------------------------------------ |
| `docs/2d-mission-lab-epic-10.md` | Epic spec + Stream A semantics (Run/Train, flows, safety, compatibility) |
| `docs/reports/EPIC-10.md`        | This report                                                              |
| `docs/development-plan.md`       | EPIC-10 streams A–I, Run/Train summary                                   |
| `docs/mvp-scope.md`              | Product mode note: AI-only UX planned; legacy routes retained            |
| `docs/ui-wireframe.md`           | Run/Train controls, strategy selector deprecation note                   |
| `docs/ai-architecture.md`        | EPIC-10 Run vs Train in AI layer table                                   |
| `docs/reports/README.md`         | EPIC-10 timeline row                                                     |

No application code changes in Stream A (documentation only).

### Decisions documented

| Decision                | Detail                                                                                         |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Run vs Train split      | Two user actions replace “run mission” + “run training” + strategy picker                      |
| Run isolation           | No experiences, no `/train`, no policyVersion bump from Run                                    |
| Train learning          | Multi-attempt + `/train` + checkpoint update; learning evidence separate from physical success |
| AI-only product         | User never picks heuristic; internal recovery labeled “safety recovery”                        |
| Backend preservation    | Heuristic, bracket recovery, legacy API fields remain for regression                           |
| Browser boundary        | Web → API only; controller accessed by API                                                     |
| EPIC-09.2 compatibility | Segmented instructions work on both paths                                                      |
| Stream A non-goals      | No 2D UI, no new API routes, no test changes                                                   |

### Validation

```bash
pnpm format:check   # pass
```

No code tests required for Stream A (docs-only).

### Explicitly not implemented (Stream A)

- API routes (`POST /run`, AI-only Train)
- Controller Run-only code path enforcement
- 2D domain types (`reach_point_2d`, `World2D`)
- Web map UI or strategy removal
- DevOps / regression migration

### Follow-up — Stream B (API contract)

See **Stream B** section below.

---

## Stream B — API Contract: AI Run and AI Train

**Status:** DONE

### Goal

Introduce product-facing **`POST /ai/run`** (inference) and **`POST /ai/train`** (learning) without breaking legacy `/mission/run` or `/training/run`.

### Delivered artifacts

| Path                                      | Purpose                                                                 |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| `apps/api/src/contracts/aiApi.ts`         | Zod request/response schemas, route constants                           |
| `apps/api/src/contracts/aiApi.test.ts`    | Contract unit tests                                                     |
| `apps/api/src/handlers/aiRun.ts`          | Inference pipeline — suggest → patch → one attempt; **no** `/train`     |
| `apps/api/src/handlers/aiTrain.ts`        | AI-only training wrapper — forces `local_ai` + internal safety fallback |
| `apps/api/src/routes/ai.ts`               | Route registration                                                      |
| `apps/api/src/routes/productAi.test.ts`   | E2E acceptance tests                                                    |
| `apps/api/src/contracts/productErrors.ts` | `AI_CONTROLLER_UNAVAILABLE`, `AI_PROPOSAL_REJECTED`                     |
| `apps/api/src/handlers/trainingRun.ts`    | `resolveTrainingLocalAiClient()` shared with legacy path                |

### API decisions

| Topic               | Decision                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------- |
| Endpoints           | `POST /ai/run`, `POST /ai/train`                                                         |
| Request             | `missionText` required; optional `robotId`, `maxRuns` (train), `targetPoint` stub        |
| No strategy field   | Product routes assume AI mode; no `trainingStrategy` / `fallbackToHeuristic` in request  |
| Run isolation       | Handler never calls `client.train()`; response `learning.trainCalled: false`             |
| Train               | Delegates to `executeTrainingRun` with `local_ai` + internal `fallbackToHeuristic: true` |
| Controller required | Both routes return **503** `AI_CONTROLLER_UNAVAILABLE` when controller down              |
| Invalid AI patch    | **422** `AI_PROPOSAL_REJECTED` before success response                                   |
| Legacy routes       | `/mission/run`, `/training/run` unchanged; EPIC-07/09 regression green                   |

### `POST /ai/run` response (summary)

- `mode: "inference"`
- `policy.before` / `policy.after` — checkpoint metadata (unchanged after run)
- `attempt` — single `TrainingRun`
- `executionScript` — script used for simulation
- `instructionPatch` — AI patch if applied
- `safetyRecovery` — internal guard/recovery label
- `learning` — `{ mode: "inference", trainUpdateApplied: false, trainCalled: false, experiencesSubmitted: 0 }`

### `POST /ai/train` response (summary)

- Extends training response with `mode: "learning"` and `policy.before/after/trainUpdateApplied`
- Includes full training session: `runs`, `bestRun`, `localAi.learning`, etc.

### Validation

```bash
pnpm --filter @modubot/api test   # 104 passed
pnpm --filter @modubot/api build  # OK
pnpm build                        # OK
pnpm test                         # OK
pnpm lint                         # OK
pnpm typecheck                    # OK
pnpm format:check                 # OK
```

### Follow-up — Stream C (Controller inference flow)

See **Stream C** section below.

---

## Stream C — Controller Inference Flow

**Status:** DONE

### Goal

Harden controller semantics: **`POST /suggest`** is inference-only (read-only persisted state); **`POST /train`** is the only mutating learning path.

### Delivered artifacts

| Path                                                                       | Purpose                                                                                         |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `services/controller/src/modubot_controller/policy/snapshot.py`            | `verify_inference_read_only`, `build_policy_learning_snapshot`, `is_baseline_policy`            |
| `services/controller/src/modubot_controller/models.py`                     | `PolicyLearningSnapshot`, `inferenceOnly` on suggest request, enriched suggest/status responses |
| `services/controller/src/modubot_controller/app.py`                        | Before/after metadata guard on `/suggest`; `isBaseline` on `/metadata` and `/learning/status`   |
| `services/controller/tests/test_inference_flow.py`                         | 10 inference vs train contract tests                                                            |
| `services/controller/tests/conftest.py`                                    | Shared `client` fixture                                                                         |
| `services/controller/README.md`                                            | Inference vs training section (EPIC-10 Stream C)                                                |
| `apps/api/src/services/localAiController.ts`                               | Sends `inferenceOnly: true` on `/suggest`                                                       |
| `packages/training/src/localAi/strategy/localAiControllerPatchStrategy.ts` | `inferenceOnly` option for Run path                                                             |
| `apps/api/src/handlers/aiRun.ts`                                           | Passes `inferenceOnly: true` to patch strategy                                                  |

### Controller behavior

| Endpoint               | Mutates checkpoint?                     | Fields added/updated                                                   |
| ---------------------- | --------------------------------------- | ---------------------------------------------------------------------- |
| `POST /suggest`        | **No** — verified before/after metadata | `inferenceOnly`, `trainingPerformed: false`, `policyMetadata` snapshot |
| `POST /train`          | **Yes** (when update applied)           | unchanged EPIC-09 lifecycle fields                                     |
| `GET /metadata`        | read-only                               | `isBaseline`                                                           |
| `GET /learning/status` | read-only                               | `checkpointLoaded`, `isBaseline`                                       |

`policyMetadata` on suggest includes: `policyVersion`, `checkpointId`, `trainingSteps`, `updateCount`, `checkpointLoaded`, `isBaseline`, `lastUpdatedAt`, `lastRewardMean`, `lastLossValue`.

### Validation

```bash
cd services/controller && pytest   # 49 passed, 1 xfailed
pnpm --filter @modubot/api test    # 104 passed
pnpm build / pnpm test / pnpm lint / pnpm typecheck / pnpm format:check  # OK
```

### Follow-up — Stream D (2D mission target model)

See **Stream D** section below.

---

## Stream D — 2D Mission Target Model

**Status:** DONE

### Goal

Introduce domain foundation for graphical target-point missions: start pose, target point, success radius, distance-to-target evaluation, and naive direct path planning — without obstacles, sensors, or compiler/sim wiring yet.

### Delivered artifacts

| Path                                               | Purpose                                                              |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| `packages/domain/src/schemas/world2d.ts`           | `Pose2D`, `TargetPoint`, `World2D` Zod schemas                       |
| `packages/domain/src/schemas/mission.ts`           | `reach_point_2d` in discriminated `missionIntentSchema`              |
| `packages/domain/src/schemas/pathResult2d.ts`      | `PathResult2D` — rotate + straight direct path                       |
| `packages/domain/src/schemas/reachPointOutcome.ts` | Distance-to-target outcome shape                                     |
| `packages/domain/src/world2d/reachPointHelpers.ts` | Helpers: distance, success radius, path, mapping from drive_distance |
| `packages/domain/src/fixtures/reachPoint2d.ts`     | Fixture: target (10, 0), default lab world                           |
| `packages/domain/src/reachPoint2d.test.ts`         | 11 domain tests                                                      |
| `apps/api/src/contracts/aiApi.ts`                  | `targetPoint` aligned with domain `TargetPoint`                      |

### Domain decisions

| Decision          | Detail                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| Mission union     | `MissionIntent` = `drive_distance` \| `reach_point_2d`                                           |
| Product pipeline  | Text/API paths still **drive_distance only** — compiler + product schemas unchanged semantically |
| Success criterion | `distanceToTarget <= toleranceMeters` via `evaluateReachPointOutcome`                            |
| Path MVP          | `buildDirectPathResult` — rotate to face target, then straight drive (no obstacles)              |
| Compatibility     | `driveDistanceIntentToReachPointIntent` maps drive 10m → target (10, 0)                          |
| Default world     | 50×50 m lab, origin (0, 0), id `mvp_lab_flat`                                                    |
| Out of scope      | Compiler reach-point compile, sim success by target distance, API targetPoint wiring (Stream E)  |

### Validation

```bash
pnpm --filter @modubot/domain test   # 19 passed
pnpm build / pnpm test / pnpm lint / pnpm typecheck / pnpm format:check  # OK
```

### Follow-up — Stream E (Web 2D mission planner)

See **Stream E** section below.

---

## Stream E — Web 2D Mission Planner

**Status:** DONE

### Goal

Replace text-first mission input with a **2D map + click target** product UI. Run/Train call `/ai/run` and `/ai/train`; strategy selector and fallback checkbox removed from product surface.

### Delivered artifacts

| Path                                               | Purpose                                                         |
| -------------------------------------------------- | --------------------------------------------------------------- |
| `apps/web/src/components/MissionMap2D.tsx`         | SVG 2D field — click target, start marker, success radius       |
| `apps/web/src/components/MissionRuntimeLab.tsx`    | Product lab — Run/Train, policy status, advanced debug textarea |
| `apps/web/src/components/AiRunResultsPanel.tsx`    | Inference result panel                                          |
| `apps/web/src/lib/ai-api.ts`                       | `fetchAiRun`, `fetchAiTrain` clients                            |
| `apps/web/src/lib/mission-map.ts`                  | World bounds, coordinate transforms, mission text derivation    |
| `apps/web/src/lib/mission-map.test.ts`             | Map helper unit tests                                           |
| `apps/api/src/services/missionTarget.ts`           | API: derive mission text from `targetPoint`                     |
| `apps/api/src/handlers/aiRun.ts`, `aiTrain.ts`     | Wire `targetPoint` → mission text                               |
| `apps/web/src/app/globals.css`                     | Map + policy status styles                                      |
| `apps/web/src/components/TrainingResultsPanel.tsx` | `productAiMode` — hide strategy UI                              |

### UI behavior

| Element       | Behavior                                                            |
| ------------- | ------------------------------------------------------------------- |
| 2D map        | Click to place target; dashed success radius; robot start at origin |
| Run           | `POST /ai/run` with `targetPoint` — disabled until target selected  |
| Train         | `POST /ai/train` with `targetPoint` + `maxRuns`                     |
| Policy status | Shows checkpoint/version after successful Run or Train              |
| API status    | Header pill (`ApiStatus`) — online/offline                          |
| Advanced      | Collapsed debug mission textarea (not primary input)                |
| Hidden        | Training strategy selector, fallback checkbox                       |

### Manual verification

1. Open web → click map at ~(10, 0) → target + success radius appear.
2. Run disabled without target; enabled after click.
3. With ai-lab: Run shows policy metadata unchanged; Train may bump version.
4. Without controller: Run/Train show `AI_CONTROLLER_UNAVAILABLE`.

### Validation

```bash
pnpm --filter @modubot/web build / lint / typecheck / test  # OK
pnpm build / pnpm test (106 API) / lint / typecheck / format:check  # OK
```

### Follow-up — Stream F (Attempt Explorer)

See **Stream F** section below.

---

## Stream F — Attempt Explorer for Run/Train Sessions

**Status:** DONE

### Goal

Visual attempt switching on the 2D map with per-attempt instruction/telemetry/evidence inspection for Run (single attempt) and Train (multi-attempt).

### Delivered artifacts

| Path                                              | Purpose                                                      |
| ------------------------------------------------- | ------------------------------------------------------------ |
| `apps/web/src/lib/attempt-paths.ts`               | Path view models from training runs                          |
| `apps/web/src/lib/attempt-paths.test.ts`          | Path helper unit tests                                       |
| `apps/web/src/components/AttemptExplorer.tsx`     | Attempt list + session context                               |
| `apps/web/src/components/AttemptDetailsPanel.tsx` | Per-attempt metrics, instructions, evidence                  |
| `apps/web/src/components/MissionMap2D.tsx`        | Multi-path rendering — solid selected, dashed others, best ★ |
| `apps/web/src/components/MissionRuntimeLab.tsx`   | Wired selection state, active tab explorer                   |
| `apps/web/src/app/globals.css`                    | Attempt list + path styles                                   |

### UI behavior

| Element      | Behavior                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| Run          | One attempt path (solid, selected); policy checkpoint in details                                            |
| Train        | All attempt paths; selected solid, others dashed; best marked ★                                             |
| Selection    | Click attempt row or path on map                                                                            |
| Details      | Status, distances, duration, score, patch source/reason, module instructions, telemetry, AI/safety evidence |
| Hidden scope | No scrubber, no playback animation, no obstacles                                                            |

### Manual verification

1. Run at target (10, 0) → one bold path from start to actual distance.
2. Train → multiple paths; best attempt has ★ badge; switching updates details panel.
3. Click dashed path → becomes selected (solid).

### Validation

```bash
pnpm --filter @modubot/web build / lint / typecheck / test (19)  # OK
pnpm build / pnpm test (106 API) / lint / typecheck / format:check  # OK
```

### Follow-up — Stream G (Hide strategy UI)

See **Stream G** section below.

---

## Stream G — Hide Strategy UI / AI-only Product Mode

**Status:** DONE

### Goal

Remove user-facing strategy selection from the product UI and lock **AI-only mode** — Run vs Train as the only user actions.

### Delivered artifacts

| Path                                               | Purpose                                                 |
| -------------------------------------------------- | ------------------------------------------------------- |
| `apps/web/src/lib/product-ai-formatters.ts`        | Product labels — "Safety recovery" not "Heuristic mode" |
| `apps/web/src/lib/product-ai-formatters.test.ts`   | Formatter unit tests                                    |
| `apps/web/src/components/MissionRuntimeLab.tsx`    | `AiProductStatusPanel` — controller + policy status     |
| `apps/web/src/components/AttemptDetailsPanel.tsx`  | Product instruction/recovery evidence copy              |
| `apps/web/src/components/AttemptExplorer.tsx`      | AI-only session copy                                    |
| `apps/web/src/app/page.tsx`                        | Readiness — AI-only + legacy debug routes               |
| `apps/web/src/app/layout.tsx`                      | Updated product description                             |
| `apps/web/src/components/TrainingResultsPanel.tsx` | Legacy debug panel — `productAiMode` hides strategy UI  |

### Product UI changes

| Hidden                                       | Visible                          |
| -------------------------------------------- | -------------------------------- |
| Training strategy dropdown                   | Run / Train buttons              |
| Fallback checkbox                            | AI controller availability badge |
| Heuristic as selectable mode                 | Policy version / checkpoint      |
| Self-learning strategy labels (product path) | Safety/recovery evidence badges  |

### Compatibility notes

- `POST /ai/run` and `POST /ai/train` — no strategy fields in request schema (verified in `aiApi.test.ts`)
- `POST /training/run` with `trainingStrategy: heuristic` — unchanged for regression tests
- Internal `fallbackToHeuristic: true` in `executeAiTrain` — safety only, not user-facing
- Heuristic optimizer, bracket recovery, safety guard — backend unchanged

### Validation

```bash
pnpm --filter @modubot/web build / lint / typecheck / test (24)  # OK
pnpm --filter @modubot/api test (106)  # OK
pnpm build / test / lint / typecheck / format:check  # OK
```

### Follow-up — Stream H (DevOps & regression safety)

See **Stream H** section below.

---

## Stream H — DevOps & Regression Safety

**Status:** DONE

### Goal

Verify EPIC-10 Run/Train and 2D UI do not break controller optional profile, API boundary, legacy regression anchors, segmentation, and local_ai safety.

### Delivered artifacts

| Path                                                   | Purpose                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| `infra/docker-compose.local.yml`                       | Controller on `controller` + `ai-lab` profiles (not default) |
| `infra/docker-smoke.sh`                                | Baseline smoke + `/ai/*` 503 without controller              |
| `infra/docker-smoke-controller.sh`                     | EPIC-10 `/ai/run`, `/ai/train`, legacy anchors, drive 100m   |
| `package.json`                                         | `pnpm docker:smoke:controller` script                        |
| `apps/api/src/regression/webExecutionBoundary.test.ts` | `/ai/run`, `/ai/train` API-only boundary                     |
| `.cursor/rules/devops-stream-docker.mdc`               | Controller profile docs                                      |

### Validation results

| Check                                      | Result                                                                                 |
| ------------------------------------------ | -------------------------------------------------------------------------------------- |
| `pnpm install`                             | OK                                                                                     |
| `pnpm build`                               | OK (8 packages)                                                                        |
| `pnpm test`                                | OK — API **107**, web 24, training 105, …                                              |
| `pnpm lint` / `typecheck` / `format:check` | OK                                                                                     |
| Controller `pytest`                        | **49 passed**, 1 xfailed                                                               |
| `pnpm docker:smoke` (web+api only)         | **All passed** — includes `/ai/run`, `/ai/train` → 503 without controller              |
| `pnpm docker:smoke:controller`             | **All passed** — Run policy unchanged, Train submits experiences, EPIC-07/09.2 anchors |

### Docker status (2026-05-24)

**Default** (`docker compose up`):

```
api (healthy :4000), web (:3000) — no Ollama, n8n, controller
```

**Controller profile** (`--profile controller`):

```
api, web, controller (:8081) — sufficient for AI Run/Train smoke
```

**Full ai-lab** (`--profile ai-lab`) — adds n8n, Postgres, Ollama; not required for EPIC-10 validation.

### Regression anchors preserved

- EPIC-07: drive 10m heuristic training (2 runs, ~2.832m initial)
- EPIC-08/09: local_ai safety tests green in `pnpm test`
- EPIC-09.2: drive 100m segmentation via Docker controller smoke
- Web boundary: no `@modubot/compiler/sim/training` imports; no direct `:8081` calls
- `/ai/run`: `learning.trainCalled=false`, policy before === after
- Legacy `/mission/run`, `/training/run`: unchanged

### Follow-up — Stream I (Final QA)

See **Stream I** and **Definition of Done** sections below.

---

## EPIC-10.2 — Phase-Locked 2D Training Recovery

**Status:** DONE

### Goal

Prevent 2D target training from corrupting a valid turn phase when the heading is already good and only the straight drive phase needs calibration.

### Delivered artifacts

| Path                                                                            | Change                                                                           |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `packages/training/src/patching/strategy/reachPointPhasePatchStrategy.ts`       | Phase-locked recovery: heading gate, drive-only scaling, phase-local bracket     |
| `packages/training/src/localAi/strategy/localAiControllerPatchStrategy.ts`      | Rejects full-script AI proposals for `reach_point_2d`; uses phase recovery       |
| `packages/training/src/loop/runTrainingLoop.ts`                                 | 2D train can continue after a worsened failed attempt while safe recovery exists |
| `packages/training/src/schemas/instructionPatchView.ts`                         | `phaseEvidence`: patched phase, frozen phase, heading gate, scale                |
| `apps/web/src/components/AttemptDetailsPanel.tsx`                               | Shows patched phase, frozen phase, heading gate, and drive scale                 |
| `packages/training/src/loop/runTrainingLoop.reachPoint.test.ts`                 | Observed-style off-axis regression reaches target within max attempts            |
| `packages/training/src/localAi/strategy/localAiControllerPatchStrategy.test.ts` | AI full-script patch is corrected to phase recovery for 2D                       |

### Phase-locking strategy

- Heading threshold: `REACH_POINT_HEADING_ERROR_THRESHOLD_RAD = 3°`.
- If heading gate is rejected: patch `differential_turn`; freeze drive.
- If heading gate is accepted: freeze `differential_turn`; patch `drive_forward`.
- Drive scale: `plannedDriveDistance / max(alongTrackProgress, 0.05)`, clamped by existing safe duration scale bounds.
- Bracket recovery is phase-local: only acceptable-heading attempts with compatible turn duration are used for drive interpolation.
- Local AI controller proposals are still requested for product learning flow, but full-script duration changes are not applied to `reach_point_2d`; they are replaced by `phase_recovery`/`physical_bracket_recovery` evidence.

### Validation results (2026-05-25)

```bash
pnpm build                         # OK — 8 packages
pnpm test                          # OK — 14 tasks
pnpm lint                          # OK — 8 tasks
pnpm typecheck                     # OK — 14 tasks
pnpm format:check                  # OK
pnpm --filter @modubot/training test  # OK — 111 tests
pnpm --filter @modubot/api test       # OK — 109 tests
pnpm --filter @modubot/web build      # OK
```

### Known limitations

- Recovery is still open-loop between attempts; no mid-run closed-loop replanning.
- Phase-local bracket currently calibrates the drive phase only when heading remains acceptable and turn duration is compatible.
- Goal Sensor / Camera Observation remains EPIC-11.

---

## Stream I — Final QA, Docs & Completion Report

**Status:** DONE

### Goal

Close EPIC-10 with full validation, updated documentation, and explicit Run/Train semantics for handoff to EPIC-11.

### Documentation updated

| Path                             | Change                                             |
| -------------------------------- | -------------------------------------------------- |
| `docs/reports/EPIC-10.md`        | This report — **DONE**, epic summary, DoD, handoff |
| `docs/reports/README.md`         | EPIC-10 **DONE**; EPIC-11 handoff                  |
| `docs/development-plan.md`       | EPIC-10 **DONE**; EPIC-11 Goal Sensor scope        |
| `docs/2d-mission-lab-epic-10.md` | Epic **DONE**                                      |
| `docs/ai-architecture.md`        | EPIC-10 row **DONE**                               |
| `docs/ui-wireframe.md`           | Product UI reflects implemented 2D lab             |
| `docs/mvp-scope.md`              | Run/Train product mode finalized                   |
| `services/controller/README.md`  | Product Run vs Train reference                     |

### Final validation (2026-05-24)

```bash
pnpm install                    # OK
pnpm build                      # OK — 8 packages
pnpm test                       # OK — API 107, web 24, training 105, domain 19, …
pnpm lint                       # OK
pnpm typecheck                  # OK
pnpm format:check               # OK
pnpm docker:smoke               # OK — baseline web+api; /ai/* → 503 without controller
pnpm docker:smoke:controller    # OK — Run policy unchanged; Train experiences; EPIC-07/09.2
cd services/controller && pytest  # 49 passed, 1 xfailed
```

### Manual verification (web)

1. Open `http://localhost:3000` — 2D Mission Lab, no strategy dropdown or fallback checkbox.
2. Click target on map → Run/Train enabled; coordinates and success radius shown.
3. With `--profile controller`: Run → one solid path; policy unchanged; Train → multiple dashed/solid paths, best ★, attempt details update on selection.
4. Safety recovery evidence visible when internal fallback applies (not labeled as user strategy).

### Explicitly not implemented

- Obstacles / terrain editor
- Camera / sensor observations (EPIC-11)
- Full robot constructor
- Closed-loop runtime (mid-run replan)
- LLM critic (Ollama / n8n)
- Advanced replay time scrubber

---

## EPIC-10.3 — Live AI Training Session UX

**Status:** DONE

### Goal

Make AI training visible as a live, multi-attempt session instead of a small synchronous batch. Product semantics remain:

- **Run** = one inference attempt against the latest policy, no `/train`, no experiences submitted.
- **Train** = practice session with many attempts, experience collection, batched policy updates, and visible learning evidence.

### Delivered artifacts

| Area | Files                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| API  | `apps/api/src/handlers/aiTrainingSessions.ts`, `apps/api/src/routes/ai.ts`, `apps/api/src/contracts/aiApi.ts`, `apps/api/src/contracts/trainingApi.ts`, `apps/api/src/handlers/aiTrain.ts`, `apps/api/src/handlers/trainingRun.ts`, `apps/api/src/routes/productAi.test.ts`                                                                                                                                        |
| Web  | `apps/web/src/components/MissionRuntimeLab.tsx`, `apps/web/src/components/AttemptExplorer.tsx`, `apps/web/src/components/MissionMap2D.tsx`, `apps/web/src/lib/ai-api.ts`, `apps/web/src/lib/attempt-paths.ts`, `apps/web/src/lib/attempt-paths.test.ts`, `apps/web/src/lib/training-controls.ts`, `apps/web/src/lib/training-controls.test.ts`, `apps/web/src/lib/training-api.ts`, `apps/web/src/app/globals.css` |
| Docs | `docs/reports/EPIC-10.md`, `docs/reports/README.md`, `docs/development-plan.md`, `docs/ai-architecture.md`, `docs/2d-mission-lab-epic-10.md`                                                                                                                                                                                                                                                                       |

### Session API design

Session-based training is additive; synchronous compatibility route remains available.

| Route                                     | Behavior                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------ |
| `POST /ai/train/start`                    | Creates an in-memory training session and starts async batch progression |
| `GET /ai/train/sessions/:sessionId`       | Returns compact session snapshot for polling                             |
| `POST /ai/train/sessions/:sessionId/stop` | Marks a running session as stopped                                       |
| `POST /ai/train`                          | Existing synchronous compatibility route; still works                    |

The MVP intentionally uses **polling** (750 ms in web) rather than SSE. This keeps the API simple and satisfies near-live UX without introducing stream lifecycle handling.

### Training loop behavior

- Budgets supported by the product UI/API: **50 / 100 / 300** attempts.
- Batch sizes supported: **5 / 10 / 20** attempts.
- Each batch calls the existing AI training path, submits experiences to controller `/train`, records policy before/after, reward mean, loss, checkpoint id, and accepted/update-applied status.
- Best-so-far is selected by **final distance to target** (`reachPoint.finalDistanceToTargetMeters` / `distanceToTargetMeters` fallback), not travelled distance.
- `stopOnSuccess=true` stops the session when best attempt enters success radius; `continueAfterSuccess` can keep practicing.
- In-memory storage only; no database persistence in this MVP.

### UI changes

- Replaced `Train max attempts` with an **AI Training** block:
  - Training budget: 50 / 100 / 300
  - Batch size: 5 / 10 / 20
  - Stop on success
  - Continue after success
  - Start training / Stop training / Reset learning
- Numeric leading-zero issue is removed from product flow; helper coverage verifies `"010"` sanitizes to `10`.
- Added **Training Progress** panel:
  - session status
  - attempt progress
  - best/current distance
  - best/current reward
  - policy version
  - last policy update
  - experiences submitted
  - stop reason
  - simple SVG charts for distance and reward
- Attempt Explorer is grouped:
  - Current
  - Best
  - Milestones
  - Recent attempts
  - All attempts collapsed
- Selected attempt details show instruction phases, module commands, telemetry summary, policy update evidence, patched phase, patch reason, and safety recovery label when applicable.

### Visualization strategy

Default map layers are bounded for performance:

- selected attempt: bold solid path
- best attempt: highlighted best path with star
- current/latest attempt: highlighted endpoint/path
- last 20 attempts: faint dashed paths
- older attempts: hidden unless explicitly enabled

Layer toggles:

- Best
- Current
- Last 20
- All attempts
- Heatmap

Heatmap mode renders endpoint dots instead of hundreds of full path lines.

### Performance safeguards

- Session status returns compact attempt records, not raw full telemetry for every attempt.
- Default map view hides older attempts.
- All attempts are collapsed in the explorer.
- Heatmap avoids full line rendering for dense sessions.
- Session storage is in-memory and bounded by user-selected budget.

### Validation (2026-05-25)

```bash
pnpm --filter @modubot/training test  # OK — 111 tests
pnpm --filter @modubot/api test       # OK — 112 tests
pnpm --filter @modubot/web test       # OK — 33 tests
pnpm --filter @modubot/web build      # OK
pnpm build                            # OK — after cleaning stale .next output
pnpm test                             # OK — 14 turbo tasks
pnpm lint                             # OK — 8 packages
pnpm typecheck                        # OK — 14 turbo tasks
pnpm format:check                     # OK
```

Note: an initial parallel validation run made `next build` and `turbo build/typecheck` contend over `.next`, causing missing generated manifest/type files. Re-running sequentially after `pnpm --filter @modubot/web clean` passed.

### Known limitations

- Sessions are in-memory only; refresh/server restart loses history.
- Polling is used instead of SSE.
- Attempt detail endpoint is not separate yet; selected details use compact attempt records.
- Training batches reuse the validated backend training path; no closed-loop mid-run control.
- No obstacles, camera/sensor observations, full robot constructor, LLM critic, Ollama/n8n requirement, or browser-to-controller calls.

### Follow-up — Goal Sensor / Camera Observation

EPIC-11 can build on this session model by adding observation evidence per attempt:

- target visibility radius
- first-seen time
- closest observed distance
- confidence score
- observation-conditioned reward features
- selected-attempt detail endpoint if raw observation/telemetry grows beyond compact summaries

---

## Definition of Done — EPIC-10

- [x] UI has **Run** and **Train** as primary actions
- [x] Strategy selector hidden from product UI
- [x] Fallback checkbox hidden from product UI
- [x] **Run** uses latest AI policy checkpoint
- [x] **Run** does not update weights (`trainCalled: false`, policy unchanged)
- [x] **Train** collects experiences and may update policy checkpoint
- [x] API supports `POST /ai/run` and `POST /ai/train`
- [x] 2D target input (click map + `targetPoint`)
- [x] Attempt Explorer — selected bold/solid, others dashed, best marked
- [x] Live AI training session UX with polling progress
- [x] Session API supports start/status/stop
- [x] Training budgets 50/100/300 and batch sizes 5/10/20
- [x] Policy update batches visible in API/UI
- [x] Module instructions visible per attempt
- [x] Safety/recovery evidence remains visible (product labels)
- [x] Legacy routes compatible (`/mission/run`, `/training/run`)
- [x] Root checks + Docker smoke pass
- [x] Docs and completion report updated
- [x] Git commit recorded

---

## Handoff — EPIC-11 Goal Sensor / Camera Observation

**Next epic:** observation layer on top of 2D target/path data.

| EPIC-11 should  | Detail                                                        |
| --------------- | ------------------------------------------------------------- |
| Goal visibility | Target visible within sensor radius                           |
| Timing          | First-seen time, closest observed distance                    |
| Confidence      | Sensor confidence score per observation                       |
| Learning signal | Observation-driven evidence for AI training                   |
| Integration     | Use EPIC-10 map trajectories + attempt explorer as foundation |

| EPIC-11 must not     | Detail                                               |
| -------------------- | ---------------------------------------------------- |
| Break Run/Train      | `/ai/run` inference-only; `/ai/train` learning path  |
| Require Ollama/n8n   | Observation MVP is schema + sim hook, not LLM critic |
| Remove legacy routes | EPIC-07/08/09 regression suite stays green           |

EPIC-10 deliverables EPIC-11 can rely on:

- `World2D`, `TargetPoint`, `reach_point_2d` domain types
- Web map + Attempt Explorer with per-attempt telemetry
- `POST /ai/run` / `POST /ai/train` with `targetPoint`
- Controller inference-only `/suggest` vs mutating `/train`
- Docker `--profile controller` for AI validation without full ai-lab

---

## Related documents

- [2d-mission-lab-epic-10.md](../2d-mission-lab-epic-10.md)
- [ui-wireframe.md](../ui-wireframe.md) — 2D Mission Lab UX
- [ai-architecture.md](../ai-architecture.md)
- [development-plan.md](../development-plan.md)
- [reports/EPIC-09.md](./EPIC-09.md) — self-learning foundation
- [services/controller/README.md](../../services/controller/README.md)
