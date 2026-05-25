import type {
  DriveDistanceMissionIntent,
  ReachPointMissionIntent,
  RobotDefinition,
  SimulationConfig,
  WorldDefinition,
} from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

/** Full input for a mission simulation run. */
export type SimulationInput = {
  robot: RobotDefinition;
  mission: DriveDistanceMissionIntent | ReachPointMissionIntent;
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
  missionKind: "drive_distance" | "reach_point_2d";
};
