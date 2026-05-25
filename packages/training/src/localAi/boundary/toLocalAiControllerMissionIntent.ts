import {
  computeReachPointPlan,
  type DriveDistanceMissionIntent,
  type MissionIntent,
} from "@modubot/domain";

/**
 * Local AI controller wire format still uses drive_distance mission shape (EPIC-07).
 * Reach-point missions are projected to the planned straight-line drive segment.
 */
export function toLocalAiControllerMissionIntent(
  mission: MissionIntent,
): DriveDistanceMissionIntent {
  if (mission.type === "reach_point_2d") {
    const plan = computeReachPointPlan(mission);

    return {
      type: "drive_distance",
      direction: "forward",
      distanceMeters: plan.driveDistanceMeters,
      toleranceMeters: mission.toleranceMeters,
    };
  }

  return mission;
}
