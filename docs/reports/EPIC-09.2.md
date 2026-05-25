# EPIC-09.2 — Long Distance Mission Segmentation

> **Status:** DONE  
> **Streams:** Compiler/Planner · DSL validation · Simulation · Training/patching · API · UI · Tests & QA

## Goal

Support long `drive_distance` missions (e.g. **drive 100 meters**) by splitting movement into **multiple valid sequential motor segments** instead of one oversized motor command. Preserve **drive 10 meters** behavior and all EPIC-07/08/09.1 regression anchors.

**Principle:** Do not raise per-command duration to unrealistic values. Long mission = sequence of valid module instructions.

---

## Segmentation strategy

| Parameter                                              | Value                                                                              |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Max segment duration (`MAX_MOTOR_COMMAND_DURATION_MS`) | **120 000 ms**                                                                     |
| Max total straight-drive duration                      | **600 000 ms** (10 min hard cap)                                                   |
| Split algorithm                                        | Full segments of 120 000 ms + remainder on final segment                           |
| Motor sync                                             | Interleaved `left_motor` / `right_motor` pairs per segment, equal speed & duration |
| Short missions                                         | Total ≤ 120 000 ms → single segment (unchanged)                                    |

**Example — compile `drive 100 meters` (baseline 140 000 ms total):**

```
segment 1: left/right rotate 120 000 ms
segment 2: left/right rotate  20 000 ms
```

**Example — tuned ~100 m success (~494 330 ms total after training):**

```
4 × 120 000 ms + 1 × 14 330 ms
```

Compiler note: `DURATION_SEGMENTED` when `segmentCount > 1`.

---

## Delivered artifacts

### DSL — segmentation core

| Path                                                          | Purpose                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `packages/dsl/src/segmentation/straightDriveSegments.ts`      | Split, build, parse, summarize segments                                                                |
| `packages/dsl/src/segmentation/index.ts`                      | Barrel export                                                                                          |
| `packages/dsl/src/segmentation/straightDriveSegments.test.ts` | Unit tests                                                                                             |
| `packages/dsl/src/validation/validateModuleScript.ts`         | Multi-segment straight-drive validation                                                                |
| `packages/dsl/src/validation/issueCodes.ts`                   | `INCOMPATIBLE_MOTOR_SEGMENT_COUNT`, `INCOMPATIBLE_MOTOR_SEGMENT_SPEED`, `SEGMENT_DURATION_EXCEEDS_MAX` |
| `packages/dsl/src/formatting/prettyPrintModuleScript.ts`      | `# movement segments: N` pretty print                                                                  |

### Compiler

| Path                                                          | Purpose                                  |
| ------------------------------------------------------------- | ---------------------------------------- |
| `packages/compiler/src/compiler/compileDriveDistance.ts`      | Segment when total duration > 120 000 ms |
| `packages/compiler/src/compiler/compileDriveDistance.test.ts` | 10 m single segment, 100 m segmented     |

### Simulation

| Path                                                  | Purpose                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------ |
| `packages/sim/src/physics/motorControl.ts`            | Sequential segment timeline via `parseStraightDriveSegments` |
| `packages/sim/src/context/createSimulationContext.ts` | `maxCommandDurationMs` = total script duration               |
| `packages/sim/src/physics/simulateDriveDistance.ts`   | `resolveEffectiveSimulationMaxDurationMs` for long runs      |
| `packages/sim/src/segmentedDrive.test.ts`             | 100 m sequential execution, tuned success, 10 m anchor       |
| `packages/sim/src/golden.test.ts`                     | Updated effective-max semantics test                         |

### Training / patching

| Path                                                                            | Purpose                             |
| ------------------------------------------------------------------------------- | ----------------------------------- |
| `packages/training/src/patching/applyDurationPatch.ts`                          | Scale total duration → re-segment   |
| `packages/training/src/patching/bracketRecovery/motorPattern.ts`                | Total duration for bracket recovery |
| `packages/training/src/patching/bracketRecovery/proposeBracketRecoveryPatch.ts` | Uses merged absolute patch          |
| `packages/training/src/loop/runTrainingLoop.drive100m.test.ts`                  | Heuristic reaches 100 m in ≤10 runs |

### API acceptance

| Path                                                          | Purpose                                     |
| ------------------------------------------------------------- | ------------------------------------------- |
| `apps/api/src/regression/epic092FunctionalAnchor.ts`          | Frozen 100 m anchors                        |
| `apps/api/src/regression/epic092Fixtures.ts`                  | Unsafe AI mock → guard → heuristic fallback |
| `apps/api/src/regression/epic092FunctionalAcceptance.test.ts` | Mission run + training acceptance           |

### Web UI

| Path                                                         | Purpose                                                   |
| ------------------------------------------------------------ | --------------------------------------------------------- |
| `apps/web/src/lib/straight-drive-segmentation.ts`            | Client-side segment summary                               |
| `apps/web/src/components/StraightDriveSegmentationPanel.tsx` | Segment count, total duration, limit, per-module sequence |
| `apps/web/src/components/MissionRuntimeLab.tsx`              | Segmentation panel on single run                          |
| `apps/web/src/components/TrainingResultsPanel.tsx`           | Segmentation panel on best instruction                    |

---

## Behavior summary

### Compiler / planner

- Linear duration estimate from EPIC-00 baseline (10 m → 14 000 ms).
- When total > 120 000 ms → `splitDurationIntoSegments` + `buildStraightDriveSegmentCommands`.
- Emits `DURATION_SEGMENTED` compile note with segment count and totals.

### DSL validation

- Allows multiple sequential `ROTATE` pairs for straight drive.
- Requires matching left/right segment count, per-pair duration/speed, per-command max 120 000 ms.
- Rejects unsupported ops, invalid duration/speed, mismatched segments.
- Does **not** loosen global safety caps.

### Simulation

- Executes segments sequentially as one continuous run.
- Telemetry and battery accumulate across segments.
- Effective simulation max = `max(config.maxDurationMs, scriptTotalDurationMs)` capped at 600 000 ms.

### Training

- Heuristic patches scale **total duration**, then re-segment automatically.
- Bracket recovery uses total duration (not per-command mean only).
- MVP: no per-segment optimization — sequence-level scale only.
- `local_ai` per-command proposals on segmented scripts can exceed segment max → guard + heuristic fallback path used for 100 m acceptance.

### API

- Backward compatible `/mission/run` and `/training/run`.
- `compileNotes` includes `DURATION_SEGMENTED`; `prettyScript` shows segment blocks.

### UI

- Shows: **N movement segments**, **total duration**, **segment duration limit (120 000 ms)**.
- Per-module segment sequence when segmented.

---

## Validation commands & results

```bash
pnpm --filter @modubot/compiler test   # 25 passed
pnpm --filter @modubot/dsl test        # 45 passed
pnpm --filter @modubot/sim test        # 24 passed
pnpm --filter @modubot/training test   # 105 passed
pnpm --filter @modubot/api test        # 94 passed
pnpm --filter @modubot/web build       # OK
pnpm build                             # OK
pnpm test                              # OK
pnpm lint                              # OK
pnpm typecheck                         # OK
pnpm format:check                      # OK
```

---

## Explicitly not implemented

- Per-segment AI/heuristic optimization
- 2D planner, obstacles, sensors, closed-loop runtime
- Raising `MAX_MOTOR_COMMAND_DURATION_MS` as a shortcut
- `local_ai` default strategy change

---

## Known limitations

1. **local_ai direct patch on segmented scripts** — controller proposals that scale individual commands can exceed 120 000 ms per segment and fail DSL validation; use guard + heuristic fallback or sequence-level patching (future).
2. **Total duration cap** — 600 000 ms hard limit for straight-drive scripts.
3. **Battery** — very long runs may deplete battery before script completes (physics constraint).
4. **Compile baseline vs tuned duration** — naive compile for 100 m is ~140 000 ms (~28 m simulated); training scales to ~494 000 ms for physical success.

---

## Follow-up — EPIC-10 (2D World & Graphical Mission Planner)

- Replace line-only drive-distance with `reach_point_2d` and 2D trajectory planning.
- Segment long paths in 2D (waypoints) rather than duration-only splits.
- Canvas replay of multi-segment / multi-waypoint telemetry.
- Sequence-level instruction model already supports multi-step scripts — extend for turn segments and 2D pose targets.

---

## Definition of Done checklist

- [x] drive 10 meters unchanged (single segment, existing anchors green)
- [x] drive 100 meters compiles to segment sequence
- [x] Each segment valid under DSL (≤ 120 000 ms)
- [x] Simulation executes sequence as one run; telemetry/battery accumulate
- [x] Training improves segmented instructions to 100 m target
- [x] local_ai + fallback/recovery reaches 100 m (API acceptance)
- [x] UI shows segment count and segmented instruction
- [x] DSL safety not weakened
- [x] All root quality gates pass
