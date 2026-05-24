# ModuBot AI — UI Wireframe & State Model

> **EPIC-00.5 / EPIC-00.6** · Training Lab screen · Last updated: 2026-05-24

## Screen: ModuBot Training Lab

The main MVP screen is a **2D map training lab**: user views a simple robot assembly, places a target point, launches mission/training, and inspects multiple attempt trajectories with per-attempt details. No robot constructor, no 3D viewport, no map editor with obstacles.

## Text Wireframe

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Header: ModuBot AI / Training Lab          [Strategy: heuristic ▼] [Reset] │
├──────────────────┬───────────────────────────────────────────┬───────────────┤
│ Robot Assembly   │           2D Map Viewport                   │ Attempt       │
│ Summary          │                                           │ Details       │
│                  │    ○ start pose                           │               │
│ simple_car_v1    │         ╭─── ★ best known (dashed/thick)  │ Attempt #2 ★  │
│ left_motor       │    ────╯                                 │ Status: success│
│ right_motor      │              ✕ target point               │ Score: 0.92   │
│ battery          │         ═════ selected (thick solid)      │ Dist to tgt:  │
│                  │         - - - other attempts (dashed)     │   0.08 m      │
│                  │                                           │               │
│                  │  [Click map to set target]                │ Instructions  │
│                  │                                           │ left_motor …  │
│                  │                                           │ right_motor … │
│                  │                                           │               │
│                  │                                           │ Patch reason  │
│                  │                                           │ duration scale│
│                  │                                           │               │
│                  │                                           │ Telemetry     │
│                  │                                           │ duration, …   │
│                  │                                           │               │
│                  │                                           │ Observations  │
│                  │                                           │ (empty — EPIC-13)│
├──────────────────┴───────────────────────────────────────────┴───────────────┤
│ Attempt list: #0 failed │ #1 failed │ #2 ★ best │ #3 …     [Run] [Train]     │
└──────────────────────────────────────────────────────────────────────────────┘
```

## Layout Regions

| Region                  | Position         | Role                                                                          |
| ----------------------- | ---------------- | ----------------------------------------------------------------------------- |
| Header                  | Top full width   | Branding, strategy selector (heuristic / local_ai), reset session             |
| Robot Assembly Summary  | Left column      | Fixed robot view — modules, ids, capabilities summary                         |
| 2D Map Viewport         | Center (primary) | Start pose, target point, attempt trajectories                                |
| Attempt Details         | Right panel      | Selected attempt: result, instructions, patch reason, telemetry, observations |
| Attempt list + controls | Bottom strip     | All attempts in session; run mission / run training buttons                   |

---

## Map Elements

| Element                         | Visual                                        | Interaction                                   |
| ------------------------------- | --------------------------------------------- | --------------------------------------------- |
| **Start pose**                  | Circle or robot glyph at initial `Pose2D`     | Read-only in MVP (fixed or session default)   |
| **Target point**                | Crosshair / flag at user-selected coordinates | Click map to place; drag optional             |
| **Selected attempt trajectory** | **Thick solid line**                          | Click attempt in list or click line           |
| **Other attempt trajectories**  | **Dashed lines**                              | Click to select                               |
| **Best known attempt**          | ★ marker + highlight in list                  | Auto-marked after training; click for details |
| **World bounds**                | Subtle grid or border                         | Pan/zoom optional; fixed bounds in MVP        |

Trajectory colors may differ per attempt; selection emphasis is line weight (thick vs dashed), not color alone.

---

## UI Panels

### RobotAssemblyPanel

**Purpose:** Show the fixed/simple robot assembly — not a constructor.

**Contents:**

- Robot id and display name (`simple_car_v1`)
- Module list: `left_motor`, `right_motor`, `battery`
- Brief capability summary (ROTATE, energy)
- No add/remove modules in MVP

---

### MapViewport _(center)_

**Purpose:** Primary interaction surface for target placement and trajectory visualization.

**Contents:**

- `World2D` bounds rendered top-down
- Start pose marker
- Target point marker (user-placed)
- All attempt trajectories from training session
- Legend: thick = selected, dashed = others, ★ = best known

**Interactions:**

- Click empty map area → set target point (when in target-placement mode)
- Click trajectory or attempt row → select attempt → update details panel
- Optional: scrub replay along selected trajectory timeline

---

### AttemptDetailsPanel _(right)_

**Purpose:** Full context for the **selected attempt**.

**Sections:**

| Section                     | Content                                                                       |
| --------------------------- | ----------------------------------------------------------------------------- |
| **Result**                  | `missionStatus`, score, distance to target, error                             |
| **Instructions per module** | Human-readable `ModuleScript` commands                                        |
| **Patch reason**            | `PatchProvenance.rationale` — why patch was applied                           |
| **Telemetry summary**       | Duration, final pose, distance travelled, battery used                        |
| **Observations**            | Placeholder — "No observations (future sensors)" unless EPIC-13 provides data |

Empty until an attempt is selected.

---

### AttemptListPanel _(bottom)_

**Purpose:** Session-wide attempt index and quick selection.

**Columns:** `#` | Status | Score | Distance to target | ★ best known

- Click row → select attempt → thick line on map + populate details panel
- Best known row marked with ★

Terminology: **attempt** = one visual run on map; **training session** = full multi-attempt run.

---

### ControlsBar

**Purpose:** Launch pipeline actions.

| Control              | Action                                                      |
| -------------------- | ----------------------------------------------------------- |
| **Set target point** | Enable map click mode for target placement                  |
| **Run mission**      | Single simulation with current target (no patching loop)    |
| **Run training**     | Multi-attempt training session (`POST /training/run`)       |
| **Strategy**         | `heuristic` (default) or `local_ai` if controller available |
| **Reset session**    | Clear attempts, trajectories, selection                     |

---

## Self-Learning Evidence Panel _(EPIC-09 — implemented in `TrainingResultsPanel`)_

Shown after `POST /training/run` when strategy is `local_ai` or when heuristic is selected (compact “not used” state).

| Field                 | Source                                            | Notes                                       |
| --------------------- | ------------------------------------------------- | ------------------------------------------- |
| **Strategy**          | Request + `localAi.enabled`                       | Heuristic default; Local AI when opt-in     |
| **Controller status** | `localAi.available`, fallback flags               | Available / unavailable / fallback tone     |
| **Policy version**    | `localAi.learning.policyVersion`                  | `vN → vM` when update applied               |
| **Train update**      | `localAi.learning.updateApplied`, `skippedReason` | Applied / skipped / fallback message        |
| **Experience count**  | `localAi.learning.experienceCount`                | Experiences sent to `/train`                |
| **Reward / loss**     | `rewardMean`, `lastLossValue`                     | From controller train summary               |
| **Checkpoint**        | `checkpointIdAfter`                               | Persisted policy id                         |
| **Next session hint** | derived                                           | e.g. “Next local_ai run will use policy vM” |

**Fallback states:**

- **Heuristic selected** — headline: self-learning not used; details hidden
- **Controller unavailable** — fallback to heuristic; learning skipped with reason
- **Train skipped** — simulation result preserved; policy version unchanged

Browser reads evidence from API only — no direct controller calls.

---

## Legacy Panels _(EPIC-06 — interim until EPIC-11)_

Current `MissionRuntimeLab` uses horizontal track replay and text command input for `drive_distance`. EPIC-11 replaces the center viewport with 2D map and migrates controls above. Until then:

- Mission text input + parse/compile/run/train remain for regression
- Run history table maps to future Attempt list
- Script diff panel maps to Patch reason + Instructions in Attempt details

---

## UI State Model

```
Idle
  │ set target / enter mission
  ▼
TargetSet
  │ run mission OR run training
  ▼
TrainingRunning ──▶ AttemptCompleted (per attempt, updates map)
  │
  ▼
TrainingCompleted (best_known marked, all trajectories visible)
  │
  └── select attempt ──▶ AttemptSelected (thick line + details panel)
```

| State                 | Description                            | Disabled               |
| --------------------- | -------------------------------------- | ---------------------- |
| **Idle**              | No target or no session                | Train until target set |
| **TargetSet**         | Target on map, ready to run            | —                      |
| **TrainingRunning**   | Attempts executing sequentially        | Parse, new training    |
| **TrainingCompleted** | All attempts done; best_known selected | —                      |
| **AttemptSelected**   | One attempt highlighted on map         | —                      |
| **Error**             | API/validation/sim failure             | Depends on stage       |

---

## Interaction Principles

1. **Map-first** — target point and trajectories are the primary demo surface
2. **Attempt-centric** — click any attempt for full provenance (instructions, patch reason, telemetry)
3. **Best known visible** — always marked after training completes
4. **Heuristic default** — strategy selector defaults to heuristic; local_ai opt-in
5. **Web → API only** — no direct controller or Ollama calls from browser
6. **Observations honest** — show empty placeholder, not fake sensor data

## Related Documents

- [architecture.md](./architecture.md) — nearest MVP pipeline
- [mvp-scope.md](./mvp-scope.md) — in/out of scope
- [domain-model.md](./domain-model.md) — World2D, TrainingAttempt, AttemptTrajectory
- [development-plan.md](./development-plan.md) — EPIC-11 2D Map Training UI
