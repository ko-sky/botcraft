import { MISSION_ID_DRIVE_10M } from "../constants.js";
import type { MissionDefinition } from "../schemas/mission.js";
import type { World2D } from "../schemas/world2d.js";
import { defaultWorld2D } from "../world2d/reachPointHelpers.js";

export const reachPoint10mTarget = {
  x: 10,
  y: 0,
  label: "10m ahead",
} as const;

export const reachPoint10mMissionIntent = {
  type: "reach_point_2d",
  target: reachPoint10mTarget,
  startPose: { x: 0, y: 0, headingRad: 0 },
  toleranceMeters: 0.2,
} as const;

export const reachPoint10mMissionDefinition = {
  missionId: `${MISSION_ID_DRIVE_10M}_reach_point`,
  sourceText: "Reach point (10, 0)",
  intent: reachPoint10mMissionIntent,
} satisfies MissionDefinition;

export const mvpLabWorld2D = defaultWorld2D() satisfies World2D;
