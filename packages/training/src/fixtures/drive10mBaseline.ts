import {
  DEFAULT_MISSION_TOLERANCE_METERS,
  ROBOT_ID_SIMPLE_CAR_V1,
  type SimulationResult,
} from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

import {
  BASELINE_UNDERSHOOT_ACTUAL_DISTANCE_METERS,
  BASELINE_UNDERSHOOT_ERROR_METERS,
} from "../constants.js";

export const drive10mBaselineScript = {
  scriptId: "compiled_drive_10m_fwd",
  robotId: ROBOT_ID_SIMPLE_CAR_V1,
  version: "1.0.0",
  commands: [
    { moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 14_000 },
    { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 14_000 },
  ],
} satisfies ModuleScript;

export const DRIVE_10M_TARGET_METERS = 10;
export const DRIVE_10M_TOLERANCE_METERS = DEFAULT_MISSION_TOLERANCE_METERS;

const emptyTelemetry: SimulationResult["telemetry"] = [];

/** EPIC-06 baseline failed run (~2.832 m actual for 10 m target). */
export function createBaselineUndershootResult(
  overrides: Partial<Omit<SimulationResult, "telemetry">> = {},
): SimulationResult {
  return {
    status: "failed",
    targetDistanceMeters: DRIVE_10M_TARGET_METERS,
    actualDistanceMeters: BASELINE_UNDERSHOOT_ACTUAL_DISTANCE_METERS,
    errorMeters: BASELINE_UNDERSHOOT_ERROR_METERS,
    durationMs: 14_000,
    batteryUsedWh: 0.9800000000002029,
    telemetry: emptyTelemetry,
    ...overrides,
  };
}

export function createFailedUndershootResult(params: {
  actualDistanceMeters: number;
  durationMs?: number;
  batteryUsedWh?: number;
}): SimulationResult {
  const errorMeters = params.actualDistanceMeters - DRIVE_10M_TARGET_METERS;

  return {
    status: "failed",
    targetDistanceMeters: DRIVE_10M_TARGET_METERS,
    actualDistanceMeters: params.actualDistanceMeters,
    errorMeters,
    durationMs: params.durationMs ?? 14_000,
    batteryUsedWh: params.batteryUsedWh ?? 1,
    telemetry: emptyTelemetry,
  };
}

export function createFailedOvershootResult(params: {
  actualDistanceMeters: number;
  durationMs?: number;
  batteryUsedWh?: number;
}): SimulationResult {
  const errorMeters = params.actualDistanceMeters - DRIVE_10M_TARGET_METERS;

  return {
    status: "failed",
    targetDistanceMeters: DRIVE_10M_TARGET_METERS,
    actualDistanceMeters: params.actualDistanceMeters,
    errorMeters,
    durationMs: params.durationMs ?? 15_000,
    batteryUsedWh: params.batteryUsedWh ?? 1.1,
    telemetry: emptyTelemetry,
  };
}

/** Successful run inside tolerance band (e.g. 10.04 m for ±0.2 m). */
export function createSuccessfulRunResult(params: {
  actualDistanceMeters: number;
  durationMs?: number;
  batteryUsedWh?: number;
}): SimulationResult {
  const errorMeters = params.actualDistanceMeters - DRIVE_10M_TARGET_METERS;

  return {
    status: "success",
    targetDistanceMeters: DRIVE_10M_TARGET_METERS,
    actualDistanceMeters: params.actualDistanceMeters,
    errorMeters,
    durationMs: params.durationMs ?? 14_500,
    batteryUsedWh: params.batteryUsedWh ?? 1.05,
    telemetry: emptyTelemetry,
  };
}
