import type { DriveDistanceMissionIntent, TelemetryPoint } from "@modubot/domain";
import { resolveEffectiveSimulationMaxDurationMs } from "@modubot/dsl";

import type { SimulationExecutionContext } from "../context/simulationContextTypes.js";
import {
  buildDriveDistanceRunOutcome,
  type DriveDistanceRunMetrics,
  type DriveDistanceRunOutcome,
  type SimTelemetryDetail,
} from "../result/buildSimulationResult.js";
import { evaluateMissionStatus } from "../result/buildSimulationResult.js";
import type { CarSimulationState, SimulationStopReason } from "./carState.js";
import { computeAngularVelocityRadPerSec, computeCenterLinearSpeedMps } from "./kinematics.js";
import {
  getActiveMotorSpeeds,
  getMotorMaxPower,
  getNormalizedMotorOutputs,
} from "./motorControl.js";
import { MOTOR_POWER_WH_PER_NORMALIZED_SECOND } from "./constants.js";

function createInitialState(context: SimulationExecutionContext): CarSimulationState {
  const { world } = context.input;

  return {
    timeMs: 0,
    x: world.startPosition.x,
    y: world.startPosition.y,
    headingRad: world.initialHeadingRad,
    velocityMps: 0,
    leftMotorSpeed: 0,
    rightMotorSpeed: 0,
    batteryRemainingWh: context.initialBatteryWh,
    distanceTravelledMeters: 0,
  };
}

function toTelemetryDetail(
  state: CarSimulationState,
  initialBatteryWh: number,
): SimTelemetryDetail {
  const domainPoint: TelemetryPoint = {
    timeMs: state.timeMs,
    x: state.x,
    y: state.y,
    headingRad: state.headingRad,
    velocityMps: state.velocityMps,
    batteryRemainingWh: state.batteryRemainingWh,
    distanceTravelledMeters: state.distanceTravelledMeters,
  };

  return {
    ...domainPoint,
    leftMotorSpeed: state.leftMotorSpeed,
    rightMotorSpeed: state.rightMotorSpeed,
    batteryChargePercent: (state.batteryRemainingWh / initialBatteryWh) * 100,
  };
}

function applyDirection(linearSpeedMps: number, mission: DriveDistanceMissionIntent): number {
  return mission.direction === "backward" ? -linearSpeedMps : linearSpeedMps;
}

function shouldSampleTelemetry(timeMs: number, telemetryIntervalMs: number): boolean {
  return timeMs % telemetryIntervalMs === 0;
}

function stepState(
  context: SimulationExecutionContext,
  state: CarSimulationState,
  dtSec: number,
): CarSimulationState {
  const { robot, script } = context.input;
  const motorSpeeds = getActiveMotorSpeeds(robot, script, state.timeMs);
  const normalizedOutputs = getNormalizedMotorOutputs(robot, motorSpeeds);
  const maxPower = getMotorMaxPower(robot);

  let centerLinearSpeed = computeCenterLinearSpeedMps(
    robot,
    motorSpeeds.leftMotorSpeed,
    motorSpeeds.rightMotorSpeed,
  );

  if (context.missionKind === "drive_distance" && context.input.mission.type === "drive_distance") {
    centerLinearSpeed = applyDirection(centerLinearSpeed, context.input.mission);
  }

  const angularVelocity = computeAngularVelocityRadPerSec(
    robot,
    motorSpeeds.leftMotorSpeed,
    motorSpeeds.rightMotorSpeed,
  );

  const powerDrawNormalized =
    normalizedOutputs.left * maxPower.left + normalizedOutputs.right * maxPower.right;
  const batteryDrainWh = powerDrawNormalized * MOTOR_POWER_WH_PER_NORMALIZED_SECOND * dtSec;
  const nextBatteryWh = Math.max(0, state.batteryRemainingWh - batteryDrainWh);

  const nextHeading = state.headingRad + angularVelocity * dtSec;
  const displacement = centerLinearSpeed * dtSec;
  const nextX = state.x + displacement * Math.cos(nextHeading);
  const nextY = state.y + displacement * Math.sin(nextHeading);
  const nextDistance = state.distanceTravelledMeters + Math.abs(displacement);

  return {
    timeMs: state.timeMs,
    x: nextX,
    y: nextY,
    headingRad: nextHeading,
    velocityMps: Math.abs(centerLinearSpeed),
    leftMotorSpeed: motorSpeeds.leftMotorSpeed,
    rightMotorSpeed: motorSpeeds.rightMotorSpeed,
    batteryRemainingWh: nextBatteryWh,
    distanceTravelledMeters: nextDistance,
  };
}

export function simulateDriveDistance(
  context: SimulationExecutionContext,
): DriveDistanceRunOutcome {
  const { config } = context.input;
  const tickMs = config.tickMs;
  const dtSec = tickMs / 1000;
  const effectiveMaxDurationMs = resolveEffectiveSimulationMaxDurationMs({
    configMaxDurationMs: config.maxDurationMs,
    scriptTotalDurationMs: context.maxCommandDurationMs,
  });

  let state = createInitialState(context);
  const telemetryDetails: SimTelemetryDetail[] = [
    toTelemetryDetail(state, context.initialBatteryWh),
  ];

  let stopReason: SimulationStopReason = "script_complete";

  while (true) {
    if (state.batteryRemainingWh <= 0) {
      stopReason = "battery_depleted";
      break;
    }

    if (state.timeMs + tickMs > effectiveMaxDurationMs) {
      stopReason = "max_duration";
      break;
    }

    state = stepState(context, state, dtSec);
    state = { ...state, timeMs: state.timeMs + tickMs };

    if (shouldSampleTelemetry(state.timeMs, config.telemetryIntervalMs)) {
      telemetryDetails.push(toTelemetryDetail(state, context.initialBatteryWh));
    }

    if (state.batteryRemainingWh <= 0) {
      stopReason = "battery_depleted";
      break;
    }

    if (state.timeMs + tickMs > context.maxCommandDurationMs) {
      stopReason = "script_complete";
      break;
    }
  }

  const lastSample = telemetryDetails.at(-1);
  const finalDetail = toTelemetryDetail(state, context.initialBatteryWh);
  if (!lastSample || lastSample.timeMs !== finalDetail.timeMs) {
    telemetryDetails.push(finalDetail);
  }

  const batteryUsedWh = context.initialBatteryWh - state.batteryRemainingWh;
  const batteryUsedPercent = (batteryUsedWh / context.initialBatteryWh) * 100;
  const status = evaluateMissionStatus(context, state.distanceTravelledMeters, stopReason, {
    x: state.x,
    y: state.y,
    headingRad: state.headingRad,
  });
  const telemetry = telemetryDetails.map((detail) => ({
    timeMs: detail.timeMs,
    x: detail.x,
    y: detail.y,
    headingRad: detail.headingRad,
    velocityMps: detail.velocityMps,
    batteryRemainingWh: detail.batteryRemainingWh,
    distanceTravelledMeters: detail.distanceTravelledMeters,
  }));

  const metrics: DriveDistanceRunMetrics = {
    telemetry,
    telemetryDetails,
    actualDistanceMeters: state.distanceTravelledMeters,
    durationMs: state.timeMs,
    batteryUsedWh,
    batteryUsedPercent,
    status,
    stopReason,
    finalX: state.x,
    finalY: state.y,
    finalHeadingRad: state.headingRad,
  };

  return buildDriveDistanceRunOutcome(context, metrics);
}
