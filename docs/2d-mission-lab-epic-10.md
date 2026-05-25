# EPIC-10 — 2D Mission Lab: Run vs Train

> **Status:** **DONE** (Streams A–I) · Last updated: 2026-05-24  
> Completion report: [reports/EPIC-10.md](./reports/EPIC-10.md)

## Goal

Move the product from **strategy selection** (`heuristic` / `local_ai`) to a **graphical 2D mission lab** with two user-facing actions:

| Action    | Meaning                                                                           |
| --------- | --------------------------------------------------------------------------------- |
| **Run**   | AI inference with the **latest policy checkpoint** — one attempt, **no learning** |
| **Train** | AI-guided multi-attempt loop — experiences, safety recovery, **policy update**    |

**Product mode is AI-only.** Heuristic and bracket recovery remain **internal backend safety**, not user-facing strategies.

```
Graphical mission planning (target on 2D map)
  + AI-only execution
  + separate Run and Train flows
```

---

## Epic streams

| Stream | Focus                                      | Status   |
| ------ | ------------------------------------------ | -------- |
| **A**  | Product semantics: Run vs Train            | **DONE** |
| **B**  | API contract: AI Run and AI Train          | **DONE** |
| **C**  | Controller inference flow                  | **DONE** |
| **D**  | 2D mission target model (`reach_point_2d`) | **DONE** |
| **E**  | Web 2D mission planner                     | **DONE** |
| **F**  | Attempt Explorer for Run/Train sessions    | **DONE** |
| **G**  | Hide strategy UI / AI-only product mode    | **DONE** |
| **H**  | DevOps & regression safety                 | **DONE** |
| **I**  | Final QA, docs & completion report         | **DONE** |

---

## Stream A — Product semantics (this document)

### Problem today

The Training Lab exposes implementation details:

- **Run mission** vs **Run training** (pipeline jargon)
- **Training strategy:** Heuristic / Local AI
- **Fallback to heuristic** checkbox

Users must understand internal patch strategies to use the product. That blocks the 2D map demo narrative: _place target → Run → Train → Run again_.

### Target product model

After EPIC-10, the user sees:

```
2D field · robot start · target point
Run · Train
Attempt Explorer · Policy status · Instruction details
```

No strategy dropdown. AI controller availability and policy version are **status**, not a mode switch.

---

## Run — inference only

**Question answered:** _“How will the robot behave **right now** with current knowledge?”_

### User flow

1. User places or confirms **target point** on the 2D map (or interim: mission from planner).
2. User clicks **Run**.
3. UI shows loading → single attempt result on map + instruction/telemetry summary.
4. Policy version displayed is **unchanged** after Run completes.

### System flow

```
Target + mission intent
  → load latest policy checkpoint (controller metadata)
  → POST controller /suggest (inference)
  → backend applies bounded instruction patch
  → DSL validateModuleScript
  → simulation (one attempt)
  → API response (result, telemetry, instruction view)
  → UI render attempt trajectory + details

NO experiences submitted
NO POST controller /train
NO policyVersion increment from this action
```

### Run guarantees

| Rule                     | Detail                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Uses latest checkpoint   | `/suggest` reads current `policyVersion` / `checkpointId` from controller store                                         |
| Single attempt           | One simulate cycle per Run request                                                                                      |
| No learning side effects | Must not call `/train`, must not append train-update experience log for learning                                        |
| Physical proof unchanged | Mission success/failure still from simulation, not AI self-report                                                       |
| Safety may apply         | Internal guard/recovery may adjust a bad AI patch; UI labels this **AI run with safety recovery**, not “heuristic mode” |

### Run API shape (Stream B — implemented)

- **`POST /ai/run`** — see `apps/api/src/contracts/aiApi.ts`
- Request: `{ missionText, robotId?, targetPoint?, includeTelemetry? }`
- Response: `mode: "inference"`, `policy`, `attempt`, `executionScript`, `instructionPatch`, `learning.trainCalled: false`

Legacy **`POST /mission/run`** retained for compiler-only regression.

### Train API shape (Stream B — implemented)

- **`POST /ai/train`**
- Request: `{ missionText, robotId?, maxRuns?, targetPoint? }` — no strategy fields
- Response: `mode: "learning"` + full training session + `policy.before/after`

Legacy **`POST /training/run`** retained with explicit `trainingStrategy` for EPIC-07/09 tests.

---

## Train — learning loop

**Question answered:** _“Try several times, collect experience, and **improve** the policy.”_

### User flow

1. User sets target on map.
2. User clicks **Train** (optional: max attempts setting in advanced panel).
3. UI shows attempt progress on map (dashed trajectories accumulating).
4. On completion: best attempt marked, learning evidence panel shows policy before→after, experience count, reward summary.
5. User clicks **Run** again to verify improved behavior.

### System flow

```
Target + mission intent
  → load latest policy checkpoint
  → loop (maxAttempts):
       → controller /suggest
       → apply patch (+ internal safety/recovery if needed)
       → DSL validate
       → simulate
       → score / select best known instruction
       → record experience for this attempt
  → submit experiences → POST controller /train
  → policy checkpoint updated (policyVersion++, checkpointId)
  → API response with learning evidence + attempt list

MAY use internal heuristic_optimizer or physical_bracket_recovery
  when AI patch is unsafe or invalid — not exposed as user strategy
```

### Train guarantees

| Rule                     | Detail                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| Multi-attempt            | Configurable max attempts (product default TBD in Stream B)                                      |
| Learning evidence        | `policyVersionBefore/After`, `trainUpdateApplied`, `experienceCount`, reward/loss when available |
| Best known selection     | Still by **physical simulation outcome**, not AI confidence                                      |
| Safety recovery internal | Guard rejection → heuristic/recovery patch; UI copy: “Safety recovery applied”                   |
| Segmentation compatible  | Long-distance segment sequences from EPIC-09.2 work in both Run and Train                        |

---

## Heuristic role change

### Before (EPIC-07–09)

| Surface | Role                                                             |
| ------- | ---------------------------------------------------------------- |
| UI      | User picks **Heuristic** or **Local AI**                         |
| API     | `trainingStrategy: heuristic \| local_ai`, `fallbackToHeuristic` |
| Product | Two equal “modes”                                                |

### After (EPIC-10 product mode)

| Surface            | Role                                                                               |
| ------------------ | ---------------------------------------------------------------------------------- |
| UI                 | **Run** / **Train** only; policy status read-only                                  |
| API (product)      | AI-first endpoints; strategy fields hidden from product contract                   |
| Backend (internal) | `heuristic_optimizer`, `physical_bracket_recovery`, `physicalScaleGuard` unchanged |
| User-visible label | “AI controller” + optional “Safety recovery applied”                               |

**Do not delete** `@modubot/training` heuristic strategies, EPIC-07 regression tests, or `trainingStrategy` on legacy routes until Stream H signs off migration.

---

## Controller flow

### Run (inference)

```
Browser → API: Run request
API → Controller: GET /metadata (policyVersion, checkpointId)
API → Controller: POST /suggest(context with latestRun metrics from compile baseline or prior attempt)
Controller → API: bounded patch proposal
API: validate → apply → simulate
API → Browser: result (no /train)
```

### Train (learning)

```
Browser → API: Train request
API → Controller: GET /metadata
repeat attempts:
  API → Controller: POST /suggest
  API: safety guard / internal recovery
  API: validate → apply → simulate → score → store experience
API → Controller: POST /train(experiences)
Controller: weight update → new checkpoint
API → Browser: attempts + learning evidence + updated policyVersion
```

**Browser never calls controller directly** — unchanged security boundary.

---

## UI behavior (target — Streams E, G)

### Visible

- 2D map viewport (Stream E)
- Target placement
- **Run** primary button
- **Train** secondary/primary button
- Policy status: `AI controller: available | unavailable`, `Policy version: vN`, `Last trained: …`
- Attempt Explorer (Stream F): trajectories, best known, instruction details

### Hidden (Stream G)

- Training strategy selector (Heuristic / Local AI)
- “Fallback to heuristic” checkbox
- Copy that implies heuristic is a user-facing “mode”

### Copy examples

| Situation            | UI label                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal Run           | “Run with current policy (v72)”                                                                                                                               |
| Run after safety fix | “AI run — safety recovery adjusted patch”                                                                                                                     |
| Train complete       | “Training updated policy v72 → v73”                                                                                                                           |
| Controller down      | “AI controller unavailable — Run/Train disabled” (or graceful error; no silent heuristic default in product UI without explicit product decision in Stream B) |

Interim: `MissionRuntimeLab` keeps text `drive_distance` path for regression until Stream E/G land.

---

## Physical success vs learning update

EPIC-09.1 lesson applies to EPIC-10:

| Evidence                            | Proves                                        | Must not imply        |
| ----------------------------------- | --------------------------------------------- | --------------------- |
| `attempt.missionStatus: success`    | Robot reached target in simulation            | Weights were updated  |
| `learning.trainUpdateApplied: true` | Controller ran `/train` and bumped checkpoint | Mission succeeded     |
| `policyVersion` increment           | New checkpoint exists                         | Next Run will succeed |

**Run** may succeed or fail physically; **never** increments policy.  
**Train** may fail to reach target but still submit experiences; train update status is reported separately.

---

## In scope (EPIC-10 overall)

- Run vs Train product semantics (Stream A — this doc)
- AI-only product UX; internal heuristic/recovery (Streams B, G)
- 2D target mission model + trajectories (Stream D)
- 2D map planner UI (Stream E)
- Attempt explorer (Stream F)
- Regression preservation for EPIC-07/09 anchors on legacy routes (Stream H)

## Out of scope (EPIC-10)

- Ollama / n8n engineering critic
- Full PPO / Gymnasium
- Obstacles, terrain editor, 3D
- Closed-loop runtime (mid-run replan)
- Robot constructor
- Removing backend heuristic code
- Browser → controller direct calls
- Per-segment AI optimization (EPIC-09.2 limitation carries forward)

---

## Backward compatibility

| Artifact                                         | EPIC-10 expectation                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| `POST /mission/run`                              | Keep for `drive_distance` regression                                             |
| `POST /training/run` + `trainingStrategy`        | Keep for automated tests EPIC-07/08/09; product UI stops sending strategy fields |
| `trainingStrategy: heuristic` default in schema  | May remain for legacy clients; product contract defaults to AI                   |
| EPIC-07 anchor tests                             | Must stay green (Stream H)                                                       |
| EPIC-09.1 / 09.2 acceptance                      | Must stay green                                                                  |
| `@modubot/training` heuristic + bracket recovery | Internal only                                                                    |

Deprecation of text-mission input is **not** Stream A; 2D target is additive until Stream E migrates primary UX.

---

## Safety rules

1. **Untrusted controller output** — all proposals validated; invalid patches rejected.
2. **Physical scale guard** — unsafe AI scale may trigger internal fallback; user sees recovery label, not strategy switch.
3. **DSL caps** — segment duration limits (EPIC-09.2) enforced on all paths.
4. **Simulation proof** — no mission success without sim result in tolerance band.
5. **Run isolation** — Run handlers must not invoke train/update code paths (Stream B enforces in code + tests).
6. **Train bounded** — live session budgets 50/100/300, batch sizes 5/10/20, patch bounds, experience schema unchanged from EPIC-09.

---

## Primary demo scenario (post EPIC-10)

1. Open 2D Mission Lab.
2. Click target point on map.
3. **Run** — see current policy attempt (may miss target).
4. **Train** — live 50/100/300-attempt session, current/best/recent paths, policy updates every batch.
5. **Run** again — compare trajectory vs step 3.
6. Open Attempt Explorer — inspect current, best, milestones, recent attempts, instructions, patch reasons, learning evidence.

---

## Related documents

- [mvp-scope.md](./mvp-scope.md) — MVP boundaries
- [ui-wireframe.md](./ui-wireframe.md) — 2D map layout (updated for Run/Train)
- [ai-architecture.md](./ai-architecture.md) — AI layers and EPIC-10 placement
- [architecture.md](./architecture.md) — pipeline overview
- [development-plan.md](./development-plan.md) — epic roadmap
- [reports/EPIC-09.md](./reports/EPIC-09.md) — self-learning loop (predecessor)
- [reports/EPIC-09.2.md](./reports/EPIC-09.2.md) — long-distance segmentation

---

## Handoff — Stream B (API contract)

Stream B should:

1. Define `POST` routes for product **Run** and **Train** (names and request/response Zod schemas).
2. Enforce Run **no-train** invariant in handler (no `/train`, no experience persistence for learning).
3. Map Train to existing training loop with AI-only default and internal recovery.
4. Expose `policyStatus`, `learning.mode`, `attempts[]` in responses.
5. Keep legacy `/mission/run` and `/training/run` with `trainingStrategy` for regression.
6. Add contract tests for Run isolation and Train learning evidence.

Do **not** implement 2D domain types or map UI in Stream B unless required for request shape stubs.
