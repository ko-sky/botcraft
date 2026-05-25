import type { SimulationResult, TelemetryPoint } from "@modubot/domain";
import {
  evaluateReachPointOutcome,
  isReachPointMissionIntent,
  simulationResultSchema,
  telemetryPointSchema,
} from "@modubot/domain";

import type { SimulationExecutionContext } from "../context/simulationContextTypes.js";
import type { SimulationStopReason } from "../physics/carState.js";

/** Extended telemetry sample for inspection; domain fields map to EPIC-00 names. */
export type SimTelemetryDetail = TelemetryPoint & {
  leftMotorSpeed: number;
  rightMotorSpeed: number;
  batteryChargePercent: number;
};

export type DriveDistanceRunMetrics = {
  telemetry: TelemetryPoint[];
  telemetryDetails: SimTelemetryDetail[];
  actualDistanceMeters: number;
  durationMs: number;
  batteryUsedWh: number;
  batteryUsedPercent: number;
  status: SimulationResult["status"];
  stopReason: SimulationStopReason;
  finalX: number;
  finalY: number;
  finalHeadingRad: number;
};

export type DriveDistanceRunOutcome = {
  result: SimulationResult;
  telemetry: TelemetryPoint[];
  telemetryDetails: SimTelemetryDetail[];
  toleranceMeters: number;
  batteryUsedPercent: number;
  reason?: string;
};

export function isWithinTargetBand(
  distanceMeters: number,
  targetDistanceMeters: number,
  toleranceMeters: number,
): boolean {
  return (
    distanceMeters >= targetDistanceMeters - toleranceMeters &&
    distanceMeters <= targetDistanceMeters + toleranceMeters
  );
}

export function evaluateMissionStatus(
  context: SimulationExecutionContext,
  actualDistanceMeters: number,
  stopReason: SimulationStopReason,
  finalPose?: { x: number; y: number; headingRad: number },
): SimulationResult["status"] {
  if (stopReason === "battery_depleted") {
    return "failed";
  }

  if (
    context.missionKind === "reach_point_2d" &&
    isReachPointMissionIntent(context.input.mission) &&
    finalPose !== undefined
  ) {
    const outcome = evaluateReachPointOutcome(finalPose, context.input.mission);
    return outcome.withinSuccessRadius ? "success" : "failed";
  }

  return isWithinTargetBand(
    actualDistanceMeters,
    context.targetDistanceMeters,
    context.toleranceMeters,
  )
    ? "success"
    : "failed";
}

export function evaluateFailureReason(
  context: SimulationExecutionContext,
  actualDistanceMeters: number,
  stopReason: SimulationStopReason,
  status: SimulationResult["status"],
  finalPose?: { x: number; y: number; headingRad: number },
): string | undefined {
  if (status === "success") {
    return undefined;
  }

  if (stopReason === "battery_depleted") {
    return "Battery depleted before the motor script finished.";
  }

  if (stopReason === "max_duration") {
    return `Simulation stopped after reaching maxDurationMs (${context.input.config.maxDurationMs} ms).`;
  }

  if (
    context.missionKind === "reach_point_2d" &&
    isReachPointMissionIntent(context.input.mission) &&
    finalPose !== undefined
  ) {
    const outcome = evaluateReachPointOutcome(finalPose, context.input.mission);
    return `Final position (${finalPose.x.toFixed(3)}, ${finalPose.y.toFixed(3)}) is ${outcome.distanceToTargetMeters.toFixed(3)} m from target — outside success radius ${context.toleranceMeters} m.`;
  }

  const minDistance = context.targetDistanceMeters - context.toleranceMeters;
  const maxDistance = context.targetDistanceMeters + context.toleranceMeters;

  if (actualDistanceMeters < minDistance) {
    return `Undershoot: travelled ${actualDistanceMeters.toFixed(3)} m, below success band minimum ${minDistance} m.`;
  }

  if (actualDistanceMeters > maxDistance) {
    return `Overshoot: travelled ${actualDistanceMeters.toFixed(3)} m, above success band maximum ${maxDistance} m.`;
  }

  return "Mission failed.";
}

export function buildDriveDistanceRunOutcome(
  context: SimulationExecutionContext,
  metrics: DriveDistanceRunMetrics,
): DriveDistanceRunOutcome {
  const finalPose = {
    x: metrics.finalX,
    y: metrics.finalY,
    headingRad: metrics.finalHeadingRad,
  };

  const reason = evaluateFailureReason(
    context,
    metrics.actualDistanceMeters,
    metrics.stopReason,
    metrics.status,
    finalPose,
  );

  const reachPointOutcome =
    context.missionKind === "reach_point_2d" && isReachPointMissionIntent(context.input.mission)
      ? evaluateReachPointOutcome(finalPose, context.input.mission)
      : null;

  const reachPointMission =
    reachPointOutcome !== null && isReachPointMissionIntent(context.input.mission)
      ? context.input.mission
      : null;

  const result = simulationResultSchema.parse({
    status: metrics.status,
    targetDistanceMeters: context.targetDistanceMeters,
    actualDistanceMeters: metrics.actualDistanceMeters,
    errorMeters:
      reachPointOutcome !== null
        ? reachPointOutcome.signedDistanceErrorMeters
        : metrics.actualDistanceMeters - context.targetDistanceMeters,
    durationMs: metrics.durationMs,
    batteryUsedWh: metrics.batteryUsedWh,
    telemetry: metrics.telemetry,
    ...(reachPointOutcome !== null && reachPointMission !== null
      ? {
          distanceToTargetMeters: reachPointOutcome.distanceToTargetMeters,
          finalPose,
          targetPoint: {
            x: reachPointMission.target.x,
            y: reachPointMission.target.y,
          },
        }
      : {}),
  });

  for (const point of metrics.telemetry) {
    telemetryPointSchema.parse(point);
  }

  return {
    result,
    telemetry: metrics.telemetry,
    telemetryDetails: metrics.telemetryDetails,
    toleranceMeters: context.toleranceMeters,
    batteryUsedPercent: metrics.batteryUsedPercent,
    ...(reason !== undefined ? { reason } : {}),
  };
}
