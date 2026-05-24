import type { RobotDefinition } from "@modubot/domain";
import { assertValidModuleScript, getStraightDriveTotalDurationMs } from "@modubot/dsl";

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

/** Builds execution context from domain input. Validates drive-distance mission only. */
export function createSimulationContext(input: SimulationInput): SimulationExecutionContext {
  if (input.mission.type !== "drive_distance") {
    throw new Error(`Unsupported mission type: ${input.mission.type}`);
  }

  assertValidModuleScript(input.script, input.robot);

  return {
    input,
    targetDistanceMeters: input.mission.distanceMeters,
    toleranceMeters: input.mission.toleranceMeters,
    initialBatteryWh: getBatteryCapacityWh(input.robot),
    maxCommandDurationMs: getMaxCommandDurationMs(input),
  };
}
