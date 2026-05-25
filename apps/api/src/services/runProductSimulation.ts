import type { MissionIntent } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";
import type { RobotDefinition } from "@modubot/domain";
import { runDriveDistanceSimulation } from "@modubot/sim";

import { buildMvpWorldForMission, resolveMvpSimulationConfig } from "./mvpSimulation.js";

export function runProductSimulation(params: {
  robot: RobotDefinition;
  intent: MissionIntent;
  script: ModuleScript;
}) {
  return runDriveDistanceSimulation({
    robot: params.robot,
    mission: params.intent,
    world: buildMvpWorldForMission(params.intent),
    config: resolveMvpSimulationConfig(),
    script: params.script,
  });
}
