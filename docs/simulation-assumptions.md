# ModuBot AI — Simulation Assumptions

> **EPIC-00.4** · Physics model and success criteria · Last updated: 2026-05-23

## Purpose

The MVP simulation is a **2D top-down car model** designed for **deterministic control-script evaluation**, not realistic robotics physics. The goal is to answer one question reliably: _did this script move the car the intended distance?_

## Simulation Type

| Property    | Value                                                       |
| ----------- | ----------------------------------------------------------- |
| Dimension   | 2D top-down                                                 |
| Integrator  | Fixed timestep (exact value TBD in EPIC-03, e.g. 16 ms)     |
| Determinism | **Required** — same script + same config → identical output |
| Randomness  | None in MVP                                                 |
| Collision   | None (no obstacles)                                         |

## World Assumptions

| Assumption        | Detail                                               |
| ----------------- | ---------------------------------------------------- |
| Surface           | Flat 2D plane                                        |
| Gravity           | No vertical axis; no gravity effect on motion        |
| Obstacles         | None                                                 |
| Terrain           | Uniform; no friction zones or slopes                 |
| Coordinate system | Meters; X forward, Y lateral                         |
| Start position    | `x = 0`, `y = 0`                                     |
| Initial heading   | Forward along **positive X axis** (`headingRad = 0`) |
| Target line       | `x = distanceMeters` (e.g. 10 m for first demo)      |

The world is infinite in extent for MVP purposes; the car never leaves a meaningful boundary.

## Car Assumptions

| Assumption      | Detail                                                                                |
| --------------- | ------------------------------------------------------------------------------------- |
| Body            | Single rigid car body                                                                 |
| Drive           | Two logical motors: `left_motor`, `right_motor`                                       |
| Straight motion | Equal motor speed + equal duration → straight line along X                            |
| Turning         | Different motor speeds produce rotation _(supported in sim, not used in MVP mission)_ |
| MVP mission     | Uses **equal motor speeds only**                                                      |
| Wheel model     | Speed × duration maps to arc length via `wheelRadiusMeters`                           |
| Friction        | Constant `frictionCoefficient` from `RobotPhysicsConfig`                              |
| Mass            | Affects acceleration/deceleration model (simplified in MVP)                           |
| Battery         | Drains proportional to motor power draw over time                                     |

### Kinematic Baseline (MVP)

For equal-speed forward drive:

```
wheelLinearSpeed = motorSpeed × maxLinearSpeed(wheelRadius, maxSpeed)
distance ≈ wheelLinearSpeed × effectiveDuration × efficiencyFactor
```

Exact formulas and efficiency factors are implemented in EPIC-03. EPIC-00 fixes **intent**: deterministic mapping from script to distance.

## Motor Command Semantics

`ROTATE` command:

| Parameter    | Meaning                                                    |
| ------------ | ---------------------------------------------------------- |
| `speed`      | Normalized motor output, clamped to `[0, module.maxSpeed]` |
| `durationMs` | Active rotation time in simulation milliseconds            |

Both motors receive commands simultaneously. Simulation stops when all commands complete or battery is depleted (failure case).

## Success Criteria

**Mission:** Drive 10 meters forward  
**Tolerance:** ±0.2 meters

```
targetDistanceMeters = 10.0
toleranceMeters = 0.2

success if:
  actualDistanceMeters >= 9.8
  AND actualDistanceMeters <= 10.2
```

| Outcome                 | Condition                                 |
| ----------------------- | ----------------------------------------- |
| **Success**             | Distance within `[9.8, 10.2]` m           |
| **Failed — undershoot** | `actualDistanceMeters < 9.8`              |
| **Failed — overshoot**  | `actualDistanceMeters > 10.2`             |
| **Failed — depleted**   | Battery exhausted before commands finish  |
| **Failed — invalid**    | Blocked by static validation (no sim run) |

`errorMeters = actualDistanceMeters - targetDistanceMeters`

## Telemetry Expectations

The simulation runtime emits a time series of `TelemetryPoint` records.

| Field                     | Unit | Description                    |
| ------------------------- | ---- | ------------------------------ |
| `timeMs`                  | ms   | Elapsed simulation time        |
| `x`, `y`                  | m    | World position                 |
| `headingRad`              | rad  | Orientation                    |
| `velocityMps`             | m/s  | Scalar speed                   |
| `batteryRemainingWh`      | Wh   | Remaining energy               |
| `distanceTravelledMeters` | m    | Integrated distance along path |

**Sampling:** Fixed interval aligned with simulation tick (e.g. every 16 ms) plus a final point at command completion.

**Usage:**

- UI replay in Simulation Viewport
- Scoring and error calculation
- Optimizer feedback (future)
- Run history table

## Determinism Requirements

> **Same input script and same simulation config must produce the same output result.**

This applies to:

- Final `actualDistanceMeters`
- `status` (success/failed)
- Full `telemetry` array (within floating-point equality tolerance documented in EPIC-03)
- `batteryUsedWh` and `durationMs`

### Determinism Enablers

1. Fixed timestep integrator (no adaptive stepping)
2. No random number generation
3. No parallel non-deterministic execution in sim core
4. Explicit seed not required (no RNG)
5. Versioned simulation config with hash logged per run

### Testing Implication

Golden-file tests: run `drive-10m-initial-script.json` twice → identical `SimulationResult`.

## Configuration Object _(EPIC-03)_

```typescript
type SimulationConfig = {
  tickMs: number;
  telemetryIntervalMs: number;
  maxDurationMs: number;
};
```

Defaults will be documented in package README during EPIC-03.

## Explicit Non-Goals (MVP Physics)

- 3D rendering or Rapier full rigid-body (future consideration only)
- Slip, suspension, or tire models
- Sensor noise or IMU simulation
- Multi-body articulation
- Environmental interaction

## Related Documents

- [domain-model.md](./domain-model.md) — `TelemetryPoint`, `SimulationResult`
- [architecture.md](./architecture.md) — simulation stage in pipeline
- [mvp-scope.md](./mvp-scope.md) — scope boundaries
