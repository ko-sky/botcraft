# ModuBot AI — Domain Model

> **EPIC-00.3** · Core entities and schemas · Last updated: 2026-05-23

## Overview

This document defines the core domain entities for ModuBot AI. Types are shown in TypeScript-like notation for clarity. Implementation will use shared Zod schemas in `packages/domain` (EPIC-02).

### MVP vs Future-Facing

| Entity                  | MVP | Notes                                              |
| ----------------------- | --- | -------------------------------------------------- |
| `RobotDefinition`       | ✅  | Fixed `simple_car_v1` only                         |
| `MotorModule`           | ✅  | `left_motor`, `right_motor`                        |
| `BatteryModule`         | ✅  | Energy tracking in simulation                      |
| `MissionIntent`         | ✅  | `drive_distance` only                              |
| `ModuleCommand`         | ✅  | `ROTATE` op only                                   |
| `ModuleScript`          | ✅  | Per-run motor script                               |
| `TelemetryPoint`        | ✅  | Full telemetry stream                              |
| `SimulationResult`      | ✅  | Pass/fail + metrics                                |
| `TrainingRun`           | 🔜  | Schema defined; loop in EPIC-07; policy in EPIC-08 |
| `ScriptPatchSuggestion` | 🔜  | LLM critique output (EPIC-09)                      |
| `MissionIntentDraft`    | 🔜  | Pre-validation parser output (EPIC-09 LLM assist)  |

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

| Field             | Purpose                                       |
| ----------------- | --------------------------------------------- |
| `type`            | Mission discriminator; MVP supports one value |
| `direction`       | Travel direction relative to initial heading  |
| `distanceMeters`  | Target distance along X axis (MVP)            |
| `toleranceMeters` | Acceptable error band, e.g. `0.2`             |

**Example:** [examples/missions/drive-10m.json](../examples/missions/drive-10m.json)

### MissionIntentDraft _(future-facing)_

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
| `moduleId`   | Which motor executes the command   |
| `op`         | Operation code; MVP: `ROTATE` only |
| `speed`      | Motor speed (0..maxSpeed)          |
| `durationMs` | How long the command runs          |

Future ops (out of MVP): `STOP`, `SET_SPEED`, differential commands for turning.

---

## ModuleScript

Executable script passed to the simulation runtime.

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

## TrainingRun _(future-facing, schema ready)_

One iteration in the optimizer / training loop.

```typescript
type TrainingRun = {
  runIndex: number;
  script: ModuleScript;
  result: SimulationResult;
  score: number;
  optimizerExplanation?: string;
};
```

| Field                  | Purpose                                            |
| ---------------------- | -------------------------------------------------- |
| `runIndex`             | 0-based run number in a session                    |
| `script`               | Script used for this run                           |
| `result`               | Simulation outcome                                 |
| `score`                | Numeric quality metric                             |
| `optimizerExplanation` | Optional human-readable note from optimizer or LLM |

---

## ScriptPatchSuggestion _(future-facing)_

Constrained output from n8n / LLM critic workflow.

```typescript
type ScriptPatchSuggestion = {
  commandIndex: number;
  field: "speed" | "durationMs";
  suggestedValue: number;
  rationale: string;
};
```

API validates each suggestion against `RobotDefinition` before applying.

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
    ├── modules: MotorModule[], BatteryModule[]
    └── physics: RobotPhysicsConfig

MissionIntent ──compile──▶ ModuleScript
                                │
                                ▼
                         Static Validator
                                │
                                ▼
                         SimulationResult
                                │
                                ├── telemetry: TelemetryPoint[]
                                └── score ──▶ TrainingRun
```

## Related Documents

- [architecture.md](./architecture.md)
- [simulation-assumptions.md](./simulation-assumptions.md)
- [mvp-scope.md](./mvp-scope.md)
