import type { RobotDefinition } from "@modubot/domain";
import { assertValidModuleScript, getStraightDriveTotalDurationMs } from "@modubot/dsl";
import { computeReachPointPlan, isReachPointMissionIntent } from "@modubot/domain";

import type { SimulationExecutionContext, SimulationInput } from "./simulationContextTypes.js";

function getBatteryCapacityWh(robot: RobotDefinition): number {
  const battery = robot.modules.find(
    (module): module is Extract<(typeof robot.modules)[number], { type: "battery" }> =>
      module.type === "battery",
  );

  if (!battery) {
    throw new Error(`Robot "${robot.robotId}" has no battery module`);
  }

  return battery.capacityWh;
}

function getMaxCommandDurationMs(input: SimulationInput): number {
  return getStraightDriveTotalDurationMs(input.script.commands);
}

/** Builds execution context from domain input. Supports drive-distance and reach-point missions. */
export function createSimulationContext(input: SimulationInput): SimulationExecutionContext {
  assertValidModuleScript(input.script, input.robot);

  const missionKind = input.mission.type;
  const targetDistanceMeters =
    missionKind === "drive_distance"
      ? input.mission.distanceMeters
      : computeReachPointPlan(input.mission).driveDistanceMeters;

  return {
    input,
    targetDistanceMeters,
    toleranceMeters: input.mission.toleranceMeters,
    initialBatteryWh: getBatteryCapacityWh(input.robot),
    maxCommandDurationMs: getMaxCommandDurationMs(input),
    missionKind,
  };
}

export function isReachPointSimulationContext(
  context: SimulationExecutionContext,
): context is SimulationExecutionContext & {
  input: SimulationInput & {
    mission: Extract<SimulationInput["mission"], { type: "reach_point_2d" }>;
  };
  missionKind: "reach_point_2d";
} {
  return (
    context.missionKind === "reach_point_2d" && isReachPointMissionIntent(context.input.mission)
  );
}
