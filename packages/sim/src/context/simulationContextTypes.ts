import type {
  DriveDistanceMissionIntent,
  RobotDefinition,
  SimulationConfig,
  WorldDefinition,
} from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

/** Full input for a drive-distance simulation run. */
export type SimulationInput = {
  robot: RobotDefinition;
  mission: DriveDistanceMissionIntent;
  world: WorldDefinition;
  config: SimulationConfig;
  script: ModuleScript;
};

/** Derived runtime context passed to the simulation engine. */
export type SimulationExecutionContext = {
  input: SimulationInput;
  targetDistanceMeters: number;
  toleranceMeters: number;
  initialBatteryWh: number;
  maxCommandDurationMs: number;
};
