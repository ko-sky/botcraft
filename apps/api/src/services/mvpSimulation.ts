import {
  defaultSimulationConfig,
  resolveMissionStartPose,
  type DriveDistanceMissionIntent,
  type ReachPointMissionIntent,
  type SimulationConfig,
  type WorldDefinition,
} from "@modubot/domain";

/** Builds the MVP flat 2D world for a mission simulation. */
export function buildMvpWorldForMission(
  mission: DriveDistanceMissionIntent | ReachPointMissionIntent,
): WorldDefinition {
  if (mission.type === "reach_point_2d") {
    const startPose = resolveMissionStartPose(mission);

    return {
      type: "flat_2d",
      startPosition: { x: startPose.x, y: startPose.y },
      initialHeadingRad: startPose.headingRad,
      targets: [
        {
          type: "target_point",
          x: mission.target.x,
          y: mission.target.y,
          toleranceMeters: mission.toleranceMeters,
        },
      ],
    };
  }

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
