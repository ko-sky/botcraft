import {
  defaultSimulationConfig,
  type DriveDistanceMissionIntent,
  type SimulationConfig,
  type WorldDefinition,
} from "@modubot/domain";

/** Builds the MVP flat 2D world for a drive-distance mission. */
export function buildMvpWorldForMission(mission: DriveDistanceMissionIntent): WorldDefinition {
  return {
    type: "flat_2d",
    startPosition: { x: 0, y: 0 },
    initialHeadingRad: 0,
    targets: [
      {
        type: "target_distance_line",
        axis: "x",
        distanceMeters: mission.distanceMeters,
        toleranceMeters: mission.toleranceMeters,
      },
    ],
  };
}

/** Default MVP simulation timing config. */
export function resolveMvpSimulationConfig(): SimulationConfig {
  return defaultSimulationConfig;
}
