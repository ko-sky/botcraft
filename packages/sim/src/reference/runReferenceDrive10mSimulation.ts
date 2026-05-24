import {
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simpleCarV1RobotDefinition,
} from "@modubot/domain";

import { runDriveDistanceSimulation } from "../engine/runSimulation.js";
import type { SimulationEngineResult } from "../engine/SimulationEngine.js";
import { loadAndValidateReferenceDrive10mModuleScript } from "../input/loadModuleScript.js";

/** Executes the EPIC-00 reference module script against MVP domain fixtures. */
export function runReferenceDrive10mSimulation(repoRoot?: string): SimulationEngineResult {
  const script = loadAndValidateReferenceDrive10mModuleScript(simpleCarV1RobotDefinition, repoRoot);

  return runDriveDistanceSimulation({
    robot: simpleCarV1RobotDefinition,
    mission: drive10mMissionIntent,
    world: drive10mWorldDefinition,
    config: drive10mSimulationConfig,
    script,
  });
}
