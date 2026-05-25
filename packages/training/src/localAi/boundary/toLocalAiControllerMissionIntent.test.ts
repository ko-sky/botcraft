import { centeredStartPose, computeReachPointPlan, drive10mMissionIntent } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import { toLocalAiControllerMissionIntent } from "./toLocalAiControllerMissionIntent.js";

describe("toLocalAiControllerMissionIntent", () => {
  it("maps reach_point_2d to drive_distance using planned straight segment", () => {
    const mission = {
      type: "reach_point_2d" as const,
      target: { x: 31.5, y: 31.5 },
      startPose: centeredStartPose(),
      toleranceMeters: 0.2,
    };

    const projected = toLocalAiControllerMissionIntent(mission);
    const plan = computeReachPointPlan(mission);

    expect(projected).toEqual({
      type: "drive_distance",
      direction: "forward",
      distanceMeters: plan.driveDistanceMeters,
      toleranceMeters: 0.2,
    });
  });

  it("passes through drive_distance missions unchanged", () => {
    expect(toLocalAiControllerMissionIntent(drive10mMissionIntent)).toEqual(drive10mMissionIntent);
  });
});
