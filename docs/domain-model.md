# ModuBot AI — Domain Model

> **EPIC-00.3** · Core entities and schemas · Last updated: 2026-05-24  
> **Scope update:** module capabilities, Instruction Plan/Patch, versioning, observations

## Overview

This document defines the core domain entities for ModuBot AI. Types are shown in TypeScript-like notation for clarity. Implementation uses shared Zod schemas in `packages/domain` (EPIC-02+).

ModuBot treats the robot as a **modular system**. Instructions are **versioned and patchable**. `ModuleScript` is the MVP executable form; **Instruction Plan** is the architectural evolution of the same concept.

### MVP vs Future-Facing

| Entity                    | MVP | Notes                                                               |
| ------------------------- | --- | ------------------------------------------------------------------- |
| `RobotDefinition`         | ✅  | Fixed `simple_car_v1` only                                          |
| `MotorModule`             | ✅  | `left_motor`, `right_motor`                                         |
| `BatteryModule`           | ✅  | Energy tracking in simulation                                       |
| `ModuleCapability`        | 🔜  | Actuation / observation / constraints (schema roadmap)              |
| `MissionIntent`           | ✅  | `drive_distance` today; `reach_point_2d` planned (EPIC-10)          |
| `World2D`                 | 🔜  | 2D map bounds and coordinate system (EPIC-10)                       |
| `Pose2D`                  | 🔜  | Start pose on map (EPIC-10)                                         |
| `TargetPoint`             | 🔜  | User-selected goal on 2D map (EPIC-10)                              |
| `ReachPointMissionIntent` | 🔜  | `reach_point_2d` mission type (EPIC-10)                             |
| `TrainingAttempt`         | 🔜  | One visual run on map; alias/evolution of `TrainingRun` (EPIC-11+)  |
| `AttemptTrajectory`       | 🔜  | Path points for map rendering (EPIC-09–10)                          |
| `PatchProvenance`         | 🔜  | Why patch was applied — maps from `patchReason` (EPIC-12)           |
| `AttemptTelemetrySummary` | 🔜  | Per-attempt metrics for details panel (EPIC-12)                     |
| `ObservationPlaceholder`  | 🔜  | Empty/future-ready observations field (EPIC-13)                     |
| `ModuleCommand`           | ✅  | `ROTATE` op only                                                    |
| `ModuleScript`            | ✅  | Per-run motor script (= instruction v1 format)                      |
| `InstructionPlan`         | 🔜  | Versioned multi-module plan (EPIC-12+)                              |
| `InstructionCandidate`    | ✅  | EPIC-07.5 — wraps `ModuleScript` in `@modubot/training/instruction` |
| `InstructionPatch`        | ✅  | EPIC-07.5 compatibility + EPIC-07 `ScriptPatch` engine              |
| `InstructionVersion`      | ✅  | EPIC-07.5 — maps from `TrainingRun`                                 |
| `BestKnownInstruction`    | ✅  | EPIC-07.5 — maps from `bestScript` + `bestRun`                      |
| `ModuleObservation`       | 🔜  | Closed-loop feedback (contracts in EPIC-08+)                        |
| `TelemetryPoint`          | ✅  | Full telemetry stream                                               |
| `SimulationResult`        | ✅  | Pass/fail + metrics                                                 |
| `TrainingRun`             | ✅  | `@modubot/training` — EPIC-07                                       |
| `TrainingSession`         | ✅  | In-memory session + `bestRun` — EPIC-07                             |
| `ScriptPatch`             | ✅  | Duration patch axis — EPIC-07                                       |
| `ModuleScriptPatchResult` | ✅  | Patch apply + validation — EPIC-07                                  |
| `ScriptPatchSuggestion`   | 🔜  | LLM critique output (post-MVP); maps to `InstructionPatch`          |
| `MissionIntentDraft`      | 🔜  | Pre-validation parser output (post-MVP LLM assist)                  |

---

## Module Capability Model

Each robot module is described by three aspects — foundation of a future **capability graph**:

```typescript
type ModuleCapability = {
  moduleId: string;
  moduleType: string;
  actuation: ActuationCapability[];
  observation: ObservationCapability[];
  constraints: ModuleConstraint[];
};
```

| Aspect        | Purpose                                   |
| ------------- | ----------------------------------------- |
| `actuation`   | Operations the module can execute         |
| `observation` | Signals the module can report             |
| `constraints` | Hard limits enforced by validator and sim |

### Examples (reference — not all in MVP)

| Module type   | Actuation               | Observation             | Constraints            |
| ------------- | ----------------------- | ----------------------- | ---------------------- |
| `motor`       | `ROTATE`, `STOP`        | —                       | `maxSpeed`, `maxPower` |
| `camera`      | `SCAN`, `TRACK`         | `objectsInView`         | `fovDeg`, `maxRangeM`  |
| `gyroscope`   | —                       | `orientation`, `stable` | `sampleRateHz`         |
| `manipulator` | `REACH`, `GRAB`, `LIFT` | `inReach`               | `maxPayloadKg`         |
| `battery`     | `SUPPLY`                | `remainingWh`           | `capacityWh`           |

MVP `MotorModule` and `BatteryModule` embed constraint fields inline. A unified `ModuleCapability` view can be derived from `RobotDefinition.modules` until explicit capability schemas land.

---

## RobotDefinition

Describes a robot's modules and physical parameters. MVP uses a single fixed definition.

```typescript
type RobotDefinition = {
  robotId: string;
  name: string;
  modules: RobotModule[];
  physics: RobotPhysicsConfig;
};
```

| Field     | Purpose                                   |
| --------- | ----------------------------------------- |
| `robotId` | Stable identifier, e.g. `"simple_car_v1"` |
| `name`    | Human-readable display name               |
| `modules` | Installed hardware modules                |
| `physics` | Mass, dimensions, friction for simulation |

**Example:** [examples/robots/simple-car-v1.json](../examples/robots/simple-car-v1.json)

---

## RobotModule (union)

### MotorModule

```typescript
type MotorModule = {
  moduleId: "left_motor" | "right_motor";
  type: "motor";
  maxSpeed: number; // normalized 0..1 or m/s — fixed at implementation time
  maxPower: number; // watts or normalized unit
};
```

| Field      | Purpose                               |
| ---------- | ------------------------------------- |
| `moduleId` | Target for `ModuleCommand.moduleId`   |
| `type`     | Discriminator for validation          |
| `maxSpeed` | Upper bound for `ModuleCommand.speed` |
| `maxPower` | Energy draw modeling                  |

### BatteryModule

```typescript
type BatteryModule = {
  moduleId: "battery";
  type: "battery";
  capacityWh: number;
};
```

| Field        | Purpose                                       |
| ------------ | --------------------------------------------- |
| `moduleId`   | Always `"battery"`                            |
| `capacityWh` | Initial energy; decremented during simulation |

---

## RobotPhysicsConfig

```typescript
type RobotPhysicsConfig = {
  massKg: number;
  widthMeters: number;
  lengthMeters: number;
  wheelRadiusMeters: number;
  frictionCoefficient: number;
};
```

Used by the simulation integrator. Not mutated at runtime.

---

## MissionIntent

Structured goal produced by the mission parser and validated by the API.

```typescript
type MissionIntent = {
  type: "drive_distance";
  direction: "forward" | "backward";
  distanceMeters: number;
  toleranceMeters: number;
};
```

| Field             | Purpose                                                                    |
| ----------------- | -------------------------------------------------------------------------- |
| `type`            | Mission discriminator; `drive_distance` today; `reach_point_2d` in EPIC-10 |
| `direction`       | Travel direction relative to initial heading                               |
| `distanceMeters`  | Target distance along X axis (MVP)                                         |
| `toleranceMeters` | Acceptable error band, e.g. `0.2`                                          |

**Example:** [examples/missions/drive-10m.json](../examples/missions/drive-10m.json)

### ReachPointMissionIntent _(planned — EPIC-10)_

Structured goal for 2D target-point missions. Extends mission model beyond drive-distance line.

```typescript
type ReachPointMissionIntent = {
  type: "reach_point_2d";
  target: TargetPoint;
  startPose?: Pose2D; // default origin if omitted
  toleranceMeters: number;
};
```

| Field             | Purpose                                   |
| ----------------- | ----------------------------------------- |
| `type`            | Mission discriminator for 2D point reach  |
| `target`          | User-selected goal on the map             |
| `startPose`       | Initial robot position and heading        |
| `toleranceMeters` | Acceptable distance to target for success |

---

## World2D _(planned — EPIC-10)_

Top-down simulation space for target missions and trajectory rendering.

```typescript
type World2D = {
  worldId: string;
  widthMeters: number;
  heightMeters: number;
  origin: { x: number; y: number }; // world coordinate origin
};
```

Used by simulation and UI map viewport. MVP: flat world, no obstacles.

---

## Pose2D _(planned — EPIC-10)_

Robot position and orientation on the 2D map.

```typescript
type Pose2D = {
  x: number;
  y: number;
  headingRad: number;
};
```

Start pose is fixed or user-configurable per session. `finalPose` emitted in attempt results.

---

## TargetPoint _(planned — EPIC-10)_

User-selected goal on the 2D map.

```typescript
type TargetPoint = {
  x: number;
  y: number;
  label?: string;
};
```

Placed via UI (EPIC-11). Scoring uses `distanceToTarget` vs `toleranceMeters`.

---

### MissionIntentDraft _(future-facing — post-MVP LLM assist)_

Same shape as `MissionIntent` but marked unvalidated until API schema parse succeeds.

---

## ModuleCommand

Low-level instruction for a single robot module.

```typescript
type ModuleCommand = {
  moduleId: "left_motor" | "right_motor";
  op: "ROTATE";
  speed: number;
  durationMs: number;
};
```

| Field        | Purpose                            |
| ------------ | ---------------------------------- |
| `moduleId`   | Which module executes the command  |
| `op`         | Operation code; MVP: `ROTATE` only |
| `speed`      | Motor speed (0..maxSpeed)          |
| `durationMs` | How long the command runs          |

Future ops (out of MVP): `STOP`, `SET_SPEED`, `SCAN`, `TRACK`, manipulator ops — gated by module type and capability graph.

---

## ModuleScript _(MVP instruction format)_

Executable script passed to the simulation runtime. This is **instruction version content** in the simplest form.

```typescript
type ModuleScript = {
  scriptId: string;
  robotId: string; // recommended; links script to robot definition
  commands: ModuleCommand[];
};
```

| Field      | Purpose                                   |
| ---------- | ----------------------------------------- |
| `scriptId` | Unique id for history and diff            |
| `robotId`  | Robot this script was compiled for        |
| `commands` | Ordered list; MVP runs motors in parallel |

**Example:** [examples/scripts/drive-10m-initial-script.json](../examples/scripts/drive-10m-initial-script.json)

---

## InstructionPlan _(future-facing)_

Versioned plan for controlling robot modules. Generalizes `ModuleScript`:

```typescript
type InstructionPlan = {
  planId: string;
  robotId: string;
  version: number;
  segments: InstructionSegment[]; // sequential blocks
  metadata?: InstructionPlanMetadata;
};

type InstructionSegment = {
  segmentId: string;
  parallel: ModuleCommand[]; // commands run together in this segment
  // future: condition?: ObservationPredicate for closed-loop branches
};

type InstructionPlanMetadata = {
  missionId?: string;
  createdAt?: string;
  parentVersion?: number;
};
```

MVP executes flat `ModuleCommand[]` as a single implicit parallel segment. EPIC-12+ may introduce explicit segments without breaking existing scripts.

---

## Instruction compatibility layer _(EPIC-07.5 Stream B — implemented)_

Location: `packages/training/src/instruction/` — **additive**; does not replace `ModuleScript` runtime.

| New term                 | Legacy / executable       | Adapter                                                                         |
| ------------------------ | ------------------------- | ------------------------------------------------------------------------------- |
| `InstructionCandidate`   | `ModuleScript`            | `toInstructionCandidate()` / `candidateToModuleScript()`                        |
| `InstructionPatch`       | `ModuleScriptPatchResult` | `toInstructionPatchFromModuleScriptPatchResult()` — `rationale` = `patchReason` |
| `InstructionVersion`     | `TrainingRun`             | `toInstructionVersionFromTrainingRun()`                                         |
| `BestKnownInstruction`   | `bestScript` + `bestRun`  | `toBestKnownInstruction()` / `bestKnownToModuleScript()`                        |
| `InstructionSessionView` | `TrainingLoopResult`      | `buildInstructionSessionView()` — for optional API field (Stream E)             |

`InstructionCandidate.script` is the **same** validated DSL artifact the simulator executes. API responses still expose `bestScript` unchanged until Stream E adds optional `instructionView`.

---

## InstructionPatch _(EPIC-07.5 compatibility + EPIC-07 patch engine)_

Bounded change proposal — **primary output of optimizer and AI controller**.

**EPIC-07 patch engine** (`ScriptPatch` + `ModuleScriptPatchResult`, duration-only):

```typescript
type ScriptPatch = {
  axis: "durationMs" | "speed"; // EPIC-07: durationMs only
  moduleId: string;
  previousValue: number;
  nextValue: number;
  scaleFactor?: number;
};

type ModuleScriptPatchResult = {
  status: "patched" | "no_patch" | "rejected";
  strategyId: string; // e.g. drive_distance_duration_v1
  originalScript: ModuleScript;
  patchedScript: ModuleScript;
  patches: ScriptPatch[];
  patchReason: string;
  validationResult: ValidationResult;
};
```

**Instruction-oriented view** (EPIC-07.5 — `@modubot/training/instruction`):

```typescript
type InstructionPatch = {
  source: "initial_compiler" | "heuristic_optimizer" | "manual_correction" | "ai_controller";
  strategyId: string;
  status: "patched" | "no_patch" | "rejected";
  validationState: "pending" | "validated" | "rejected";
  rationale: string; // instruction update explanation (was patchReason)
  changes: { moduleId; field; previousValue; nextValue; scaleFactor? }[];
};
```

**Future cross-module patch** (EPIC-08+):

```typescript
type InstructionPatch = {
  patchId: string;
  origin: InstructionPatchOrigin;
  baseVersion?: number;
  changes: InstructionPatchChange[];
  rationale?: string;
};

type InstructionPatchOrigin =
  | "initial_compiler"
  | "heuristic_optimizer" // EPIC-07
  | "policy_motor_duration" // EPIC-08 first head
  | "policy_motor_speed"
  | "manual_correction"
  | "llm_critic";

type InstructionPatchChange = {
  moduleId: string;
  commandIndex?: number;
  op?: string;
  field: "speed" | "durationMs" | string;
  value: number | string | boolean;
};
```

Backend applies patch → validates → creates new instruction version → simulates. EPIC-07 performs this inside `runTrainingLoop()` without persisting `InstructionVersion` records.

### ScriptPatchSuggestion _(LLM — post-MVP)_

Constrained LLM output; maps to `InstructionPatchChange`:

```typescript
type ScriptPatchSuggestion = {
  commandIndex: number;
  field: "speed" | "durationMs";
  suggestedValue: number;
  rationale: string;
};
```

---

## InstructionVersion _(future-facing)_

Lifecycle and provenance for one instruction revision:

```typescript
type InstructionVersionState =
  | "draft"
  | "candidate"
  | "validated"
  | "simulated"
  | "best_known"
  | "rejected"
  | "archived";

type InstructionVersion = {
  versionId: string;
  planId: string;
  version: number;
  state: InstructionVersionState;
  script: ModuleScript; // MVP: content is ModuleScript; later: full InstructionPlan
  appliedPatch?: InstructionPatch;
  sourceRunIndex?: number;
  validation?: ValidationResult;
  simulationResult?: SimulationResult;
  score?: number;
};
```

The system must answer: why this version exists, which run produced it, which patch was applied, validation outcome, simulation result, and why it became best. **EPIC-07 (DONE)** provides `TrainingRun` history, `scriptVersion`, `ModuleScriptPatchResult.patches`, and `bestRun` selection in-session; **EPIC-09** adds trajectory-ready attempt output; **EPIC-12** adds formal `InstructionVersion`, `PatchProvenance`, persistence, and lifecycle states (`best_known`).

---

## TrainingAttempt _(planned — EPIC-11+)_

One visual run on the 2D map within a training session. Evolves from `TrainingRun` with trajectory and map-oriented fields.

```typescript
type TrainingAttempt = {
  attemptId: string;
  attemptIndex: number;
  instructionVersion: InstructionVersion; // or ModuleScript + metadata
  trajectory: AttemptTrajectory;
  finalPose: Pose2D;
  distanceToTarget: number;
  missionStatus: "success" | "failed";
  score: number;
  patchProvenance?: PatchProvenance;
  telemetrySummary: AttemptTelemetrySummary;
  observations?: ObservationPlaceholder[];
  isBestKnown?: boolean;
};
```

UI term: **attempt** = one line on the map. **Training session** = overall multi-attempt process.

---

## AttemptTrajectory _(planned — EPIC-09–10)_

Path sampled from simulation for map rendering.

```typescript
type AttemptTrajectory = {
  attemptId: string;
  points: { x: number; y: number; timeMs: number }[];
};
```

Derived from `TelemetryPoint[]`. Selected attempt renders as thick solid line; others as dashed; `best_known` attempt gets a marker.

---

## PatchProvenance _(planned — EPIC-12)_

Why an instruction patch was applied — maps from EPIC-07 `patchReason` and EPIC-07.5 `InstructionPatch.rationale`.

```typescript
type PatchProvenance = {
  source: "initial_compiler" | "heuristic_optimizer" | "ai_controller" | "manual_correction";
  strategyId: string;
  rationale: string;
  changes: { moduleId: string; field: string; previousValue: number; nextValue: number }[];
  validationState: "validated" | "rejected";
};
```

Shown in attempt details panel (EPIC-11).

---

## AttemptTelemetrySummary _(planned — EPIC-12)_

Condensed metrics for attempt details panel (extends EPIC-07 `TrainingTelemetrySummary`).

```typescript
type AttemptTelemetrySummary = {
  durationMs: number;
  finalPose: Pose2D;
  distanceToTarget: number;
  distanceTravelledMeters: number;
  batteryUsedWh: number;
  maxVelocityMps?: number;
};
```

---

## ObservationPlaceholder _(planned — EPIC-13)_

Future-ready slot for sensor observations — empty in MVP unless explicitly provided.

```typescript
type ObservationPlaceholder = {
  timeMs: number;
  moduleId: string;
  kind: string;
  payload: Record<string, unknown> | null; // null = not implemented
  status: "empty" | "provided";
};
```

Attempt details panel shows **Observations** section as empty/future-ready until real sensors land post-MVP.

---

## ModuleObservation _(future-facing)_

Observation emitted by a module during simulation or real execution — enables closed-loop instruction updates:

```typescript
type ModuleObservation = {
  timeMs: number;
  moduleId: string;
  kind: string; // e.g. "obstacle_detected", "beacon_visible", "low_battery"
  payload: Record<string, unknown>;
};
```

MVP simulation does not emit module observations. Controller and runtime APIs should allow optional `observations: ModuleObservation[]` on training requests without requiring them. **EPIC-13** adds `ObservationPlaceholder` for UI/API extension without real sensors.

---

## TelemetryPoint

Single sample from the simulation tick loop.

```typescript
type TelemetryPoint = {
  timeMs: number;
  x: number;
  y: number;
  headingRad: number;
  velocityMps: number;
  batteryRemainingWh: number;
  distanceTravelledMeters: number;
};
```

| Field                     | Purpose                     |
| ------------------------- | --------------------------- |
| `timeMs`                  | Simulation time since start |
| `x`, `y`                  | Position in world meters    |
| `headingRad`              | Orientation                 |
| `velocityMps`             | Scalar speed                |
| `batteryRemainingWh`      | Remaining energy            |
| `distanceTravelledMeters` | Integrated path distance    |

---

## SimulationResult

Outcome of one simulation run.

```typescript
type SimulationResult = {
  status: "success" | "failed";
  targetDistanceMeters: number;
  actualDistanceMeters: number;
  errorMeters: number;
  durationMs: number;
  batteryUsedWh: number;
  telemetry: TelemetryPoint[];
  observations?: ModuleObservation[]; // future
};
```

| Field                  | Purpose                              |
| ---------------------- | ------------------------------------ |
| `status`               | Whether mission success criteria met |
| `targetDistanceMeters` | From `MissionIntent`                 |
| `actualDistanceMeters` | Final integrated distance            |
| `errorMeters`          | `actual - target` (signed)           |
| `durationMs`           | Total simulation time                |
| `batteryUsedWh`        | Energy consumed                      |
| `telemetry`            | Full replay data                     |

---

## TrainingRun _(EPIC-07 — implemented)_

One iteration in the optimizer / training loop.

```typescript
type TrainingRun = {
  runId: string;
  runIndex: number;
  scriptVersion: string;
  script: ModuleScript;
  status: "pending" | "completed" | "error";
  metrics: TrainingMetrics;
  score: number;
  missionStatus: "success" | "failed";
  reason: string | null;
  telemetrySummary: TrainingTelemetrySummary;
};
```

| Field           | Purpose                                            |
| --------------- | -------------------------------------------------- |
| `runIndex`      | 0-based run number in a session                    |
| `scriptVersion` | Version label for this script in the session       |
| `script`        | Instruction content used for this run              |
| `missionStatus` | Physical outcome (distinct from run record status) |
| `score`         | Numeric quality metric from `@modubot/training`    |

Patch provenance is on the loop step (`ModuleScriptPatchResult` between runs), not yet embedded on each `TrainingRun` row — EPIC-12 may add `appliedPatch`.

---

## ValidationResult

```typescript
type ValidationResult = { ok: true } | { ok: false; errors: ValidationError[] };

type ValidationError = {
  code: string;
  message: string;
  path?: string;
};
```

---

## Entity Relationships

```
RobotDefinition
    ├── modules: MotorModule[], BatteryModule[], …
    ├── capabilities (derived / future explicit)
    └── physics: RobotPhysicsConfig

World2D + Pose2D (start) + TargetPoint
    │
MissionIntent / ReachPointMissionIntent ──compile──▶ ModuleScript / InstructionPlan v1
                                │
                    InstructionPatch (optimizer / AI)
                                │
                                ▼
                         Static Validator
                                │
                                ▼
                         SimulationResult
                                │
                                ├── telemetry: TelemetryPoint[]
                                ├── trajectory: AttemptTrajectory (EPIC-09–10)
                                ├── observations?: ObservationPlaceholder[] (EPIC-13)
                                └── score ──▶ TrainingAttempt / TrainingRun ──▶ InstructionVersion
                                                      │
                                              PatchProvenance (EPIC-12)
                                                      │
                                              best_known selection
```

## Related Documents

- [architecture.md](./architecture.md) — Instruction Runtime, open/closed loop
- [ai-architecture.md](./ai-architecture.md) — module-aware controller, multi-head policy
- [simulation-assumptions.md](./simulation-assumptions.md)
- [mvp-scope.md](./mvp-scope.md)
