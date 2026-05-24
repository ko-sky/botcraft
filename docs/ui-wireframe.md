# ModuBot AI — UI Wireframe & State Model

> **EPIC-00.5 / EPIC-00.6** · Training Lab screen · Last updated: 2026-05-23

## Screen: ModuBot Training Lab

The first screen is a single-page lab interface for parse → compile → simulate → (future) train. It intentionally avoids game-like complexity: no map editor, no robot builder, no 3D viewport.

## Text Wireframe

```
┌──────────────────────────────────────────────────────────────┐
│ Header: ModuBot AI / Training Lab                            │
├───────────────────────┬──────────────────────────────────────┤
│ Mission Panel          │ Simulation Viewport                  │
│ - command input        │ - track line                         │
│ - parse button         │ - car marker                         │
│ - compile button       │ - target marker: 10m                 │
│ - run button           │ - replay controls                    │
│ - train button         │                                      │
├───────────────────────┼──────────────────────────────────────┤
│ Parsed Intent Panel    │ Script Panel                         │
│ - type                 │ - left_motor.rotate(...)             │
│ - direction            │ - right_motor.rotate(...)            │
│ - distance             │                                      │
│ - tolerance            │                                      │
├───────────────────────┴──────────────────────────────────────┤
│ Telemetry / Run History                                       │
│ Run | Status | Score | Actual distance | Error | Duration     │
└──────────────────────────────────────────────────────────────┘
```

## Layout Regions

| Region                  | Position          | Role                            |
| ----------------------- | ----------------- | ------------------------------- |
| Header                  | Top full width    | Branding, session title         |
| Mission Panel           | Top-left          | User input and pipeline actions |
| Simulation Viewport     | Top-right         | Visual replay                   |
| Parsed Intent Panel     | Bottom-left       | Structured mission display      |
| Script Panel            | Bottom-right      | Compiled motor script           |
| Telemetry / Run History | Bottom full width | Metrics table + run selection   |

---

## UI Panels

### MissionPanel

**Purpose:** Allows the user to enter a mission command and drive the pipeline.

**Contents:**

- Text input (placeholder: `"Drive 10 meters"`)
- **Parse** — calls API parser → fills Parsed Intent Panel
- **Compile** — generates `ModuleScript` → fills Script Panel
- **Run** — executes single simulation
- **Train** — _(future-facing)_ starts multi-run optimizer session

**Initial example command:** `"Drive 10 meters"`

---

### ParsedIntentPanel

**Purpose:** Shows structured `MissionIntent` after successful parsing.

**Fields displayed:**

- `type` — e.g. `drive_distance`
- `direction` — `forward` | `backward`
- `distance` — meters
- `tolerance` — meters

Empty until parse succeeds.

---

### ScriptPanel

**Purpose:** Shows generated per-module motor script in human-readable form.

**Example display:**

```
left_motor.rotate(speed=0.7, durationMs=14000)
right_motor.rotate(speed=0.7, durationMs=14000)
```

Optional: raw JSON toggle for debugging.

---

### SimulationViewport

**Purpose:** Simple visual replay of car movement on a horizontal track.

**Elements:**

- Horizontal track line (X axis, 0 → 12 m visible)
- Car marker (rectangle) at current replay position
- Target marker at 10 m (vertical line or flag)
- Replay controls: play, pause, scrub timeline
- Live mode during `SimulationRunning`

No obstacles, terrain, or camera controls.

---

### TelemetryPanel

**Purpose:** Shows metrics for the **selected run**.

**Metrics:**

- Final position `(x, y)`
- Final velocity
- Distance travelled
- Battery remaining / used
- Duration
- Error vs target

Can be embedded in Run History row expansion or a side detail strip.

---

### RunHistoryPanel

**Purpose:** Lists all simulation and training runs in the session.

**Columns:**

| Run | Status | Score | Actual distance | Error | Duration |

- Click row → load telemetry + replay in viewport
- Highlight best run after training completes

---

### ScriptDiffPanel _(future-facing)_

**Purpose:** Shows how the optimizer changed the script between runs.

**Example:**

```
Run 0 → Run 1
  left_motor.speed:  0.7 → 0.72
  durationMs:        14000 → 13800
```

Visible during/after `TrainingRunning` and `TrainingCompleted`. Can live as a tab on Script Panel in MVP UI phase.

---

## UI State Model

The Training Lab UI is driven by an explicit state machine. Buttons and panels enable/disable based on current state.

### State Diagram

```
                    parse
         Idle ──────────────▶ MissionParsed
          ▲                        │
          │                        │ compile
          │                        ▼
          │                  ScriptGenerated
          │                        │
          │                        │ run
          │                        ▼
          │                 SimulationRunning
          │                        │
          │                        ▼
          │               SimulationCompleted
          │                        │
          │                        │ train (future)
          │                        ▼
          │                  TrainingRunning
          │                        │
          │                        ▼
          │                 TrainingCompleted
          │
          └──────── Error ◀──────┘ (from any stage)
```

---

### Idle

| Aspect             | Detail                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------- |
| **Description**    | No mission has been parsed yet                                                           |
| **Visible panels** | Mission Panel (active), empty Parsed Intent, empty Script, empty viewport, empty history |
| **User actions**   | Enter command, click **Parse**                                                           |
| **Disabled**       | Compile, Run, Train                                                                      |

---

### MissionParsed

| Aspect             | Detail                                       |
| ------------------ | -------------------------------------------- |
| **Description**    | `MissionIntent` is available and displayed   |
| **Visible panels** | Parsed Intent Panel populated                |
| **User actions**   | Edit command and re-parse, click **Compile** |
| **Disabled**       | Run, Train                                   |

---

### ScriptGenerated

| Aspect             | Detail                                                   |
| ------------------ | -------------------------------------------------------- |
| **Description**    | `ModuleScript` is available                              |
| **Visible panels** | Script Panel populated                                   |
| **User actions**   | Re-compile, click **Run**                                |
| **Disabled**       | Train until at least one run exists _(optional UX rule)_ |

---

### SimulationRunning

| Aspect             | Detail                                 |
| ------------------ | -------------------------------------- |
| **Description**    | Simulation is executing                |
| **Visible panels** | Viewport animates car; controls locked |
| **User actions**   | None (or cancel if implemented later)  |
| **Disabled**       | Parse, Compile, Run, Train             |

---

### SimulationCompleted

| Aspect             | Detail                                                 |
| ------------------ | ------------------------------------------------------ |
| **Description**    | `SimulationResult` available                           |
| **Visible panels** | Viewport replay, telemetry, new history row            |
| **User actions**   | Scrub replay, select run, **Train** _(future)_, re-run |
| **Disabled**       | None (full pipeline available)                         |

---

### TrainingRunning _(future-facing MVP feature)_

| Aspect             | Detail                                                               |
| ------------------ | -------------------------------------------------------------------- |
| **Description**    | Multiple simulation runs executing sequentially or batched           |
| **Visible panels** | Run history updates after each run; optional ScriptDiff live updates |
| **User actions**   | Cancel training _(optional)_                                         |
| **Disabled**       | Parse, Compile, Run, Train                                           |

---

### TrainingCompleted _(future-facing MVP feature)_

| Aspect             | Detail                                                        |
| ------------------ | ------------------------------------------------------------- |
| **Description**    | Best run selected from session                                |
| **Visible panels** | Best script highlighted, best score shown, ScriptDiff summary |
| **User actions**   | Apply best script, export report, start new session           |
| **Disabled**       | None                                                          |

---

### Error

| Aspect             | Detail                                                                          |
| ------------------ | ------------------------------------------------------------------------------- |
| **Description**    | Parsing, validation, API, or simulation error                                   |
| **Visible panels** | Error banner or toast with readable message; failed panel may show partial data |
| **User actions**   | Dismiss error, fix input, retry failed step                                     |
| **Disabled**       | Depends on error stage; pipeline resets to last valid state                     |

**Error sources:**

- Parser could not extract intent
- Static validation failed (speed, duration, unknown module)
- API unreachable
- Simulation internal error

---

## Interaction Principles

1. **Progressive disclosure** — panels fill as pipeline stages complete
2. **No silent failures** — every error surfaces in UI with `code` + message
3. **Replay-first** — viewport is for understanding, not manual driving
4. **Training is optional** — single-run demo works without optimizer

## Related Documents

- [architecture.md](./architecture.md)
- [mvp-scope.md](./mvp-scope.md)
- [development-plan.md](./development-plan.md) — EPIC-10 Frontend
