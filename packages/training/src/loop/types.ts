import type { ModuleScript } from "@modubot/dsl";
import type {
  DriveDistanceMissionIntent,
  RobotDefinition,
  SimulationResult,
} from "@modubot/domain";

import type { TrainingConfig } from "../schemas/config.js";
import type { InstructionPatchStrategy } from "../patching/strategy/types.js";

/** Result returned by an injected simulation runner for one script execution. */
export type TrainingSimulationRunnerResult = {
  result: SimulationResult;
  reason?: string | null;
};

/** Dependency-injected simulation executor — keeps @modubot/training free of HTTP/API. */
export type TrainingSimulationRunner = (
  script: ModuleScript,
) => TrainingSimulationRunnerResult | Promise<TrainingSimulationRunnerResult>;

export type RunTrainingLoopParams = {
  initialScript: ModuleScript;
  robot: RobotDefinition;
  intent: DriveDistanceMissionIntent;
  config: TrainingConfig;
  runSimulation: TrainingSimulationRunner;
  /** Patch strategy — defaults to EPIC-07 drive-distance duration heuristic. */
  patchStrategy?: InstructionPatchStrategy;
};
