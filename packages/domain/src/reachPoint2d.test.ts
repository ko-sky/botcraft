import { describe, expect, it } from "vitest";

import { DEFAULT_MISSION_TOLERANCE_METERS } from "./constants.js";
import { drive10mMissionIntent } from "./fixtures/simpleCar.js";
import { reachPoint10mMissionIntent, reachPoint10mTarget } from "./fixtures/reachPoint2d.js";
import {
  isDriveDistanceMissionIntent,
  isReachPointMissionIntent,
  missionIntentSchema,
  reachPointMissionIntentSchema,
} from "./schemas/mission.js";
import { pathResult2dSchema } from "./schemas/pathResult2d.js";
import { world2dSchema } from "./schemas/world2d.js";
import {
  buildDirectPathResult,
  buildReachPointMissionIntent,
  defaultStartPose,
  defaultWorld2D,
  distanceToTarget,
  driveDistanceIntentToReachPointIntent,
  evaluateReachPointOutcome,
  isTargetWithinWorldBounds,
  isWithinSuccessRadius,
} from "./world2d/reachPointHelpers.js";

describe("@modubot/domain reach_point_2d mission", () => {
  it("parses reach point mission intent fixture", () => {
    expect(reachPointMissionIntentSchema.parse(reachPoint10mMissionIntent)).toEqual(
      reachPoint10mMissionIntent,
    );
  });

  it("discriminated missionIntentSchema accepts drive_distance and reach_point_2d", () => {
    expect(missionIntentSchema.parse(drive10mMissionIntent)).toEqual(drive10mMissionIntent);
    expect(missionIntentSchema.parse(reachPoint10mMissionIntent)).toEqual(
      reachPoint10mMissionIntent,
    );
  });

  it("type guards distinguish mission variants", () => {
    expect(isDriveDistanceMissionIntent(drive10mMissionIntent)).toBe(true);
    expect(isReachPointMissionIntent(drive10mMissionIntent)).toBe(false);
    expect(isReachPointMissionIntent(reachPoint10mMissionIntent)).toBe(true);
  });

  it("maps drive 10 meters forward to target point directly ahead", () => {
    const mapped = driveDistanceIntentToReachPointIntent(drive10mMissionIntent, {
      x: 0,
      y: 0,
      headingRad: 0,
    });

    expect(mapped.type).toBe("reach_point_2d");
    expect(mapped.target.x).toBeCloseTo(10);
    expect(mapped.target.y).toBeCloseTo(0);
    expect(mapped.toleranceMeters).toBe(drive10mMissionIntent.toleranceMeters);
  });

  it("maps drive 10 meters forward from centered start to target ahead on +X", () => {
    const mapped = driveDistanceIntentToReachPointIntent(drive10mMissionIntent);

    expect(mapped.target.x).toBeCloseTo(35);
    expect(mapped.target.y).toBeCloseTo(25);
  });
});

describe("@modubot/domain 2D world and helpers", () => {
  it("provides default start pose and world bounds", () => {
    expect(defaultStartPose()).toEqual({ x: 25, y: 25, headingRad: 0 });

    const world = defaultWorld2D();
    expect(world2dSchema.parse(world)).toEqual(world);
    expect(isTargetWithinWorldBounds(reachPoint10mTarget, world)).toBe(true);
  });

  it("buildReachPointMissionIntent applies default tolerance", () => {
    const intent = buildReachPointMissionIntent({ target: { x: 5, y: 5 } });

    expect(intent.type).toBe("reach_point_2d");
    expect(intent.toleranceMeters).toBe(DEFAULT_MISSION_TOLERANCE_METERS);
    expect(intent.startPose).toBeUndefined();
  });
});

describe("@modubot/domain distance-to-target and success radius", () => {
  it("computes distance from pose to target", () => {
    const start = { x: 0, y: 0, headingRad: 0 };
    expect(distanceToTarget(start, { x: 3, y: 4 })).toBe(5);
  });

  it("evaluates within success radius", () => {
    expect(isWithinSuccessRadius(0.1, 0.2)).toBe(true);
    expect(isWithinSuccessRadius(0.25, 0.2)).toBe(false);
  });

  it("evaluateReachPointOutcome marks success inside tolerance", () => {
    const intent = buildReachPointMissionIntent({
      target: { x: 10, y: 0 },
      toleranceMeters: 0.2,
    });

    const success = evaluateReachPointOutcome({ x: 9.9, y: 0, headingRad: 0 }, intent);
    expect(success.distanceToTargetMeters).toBeCloseTo(0.1);
    expect(success.withinSuccessRadius).toBe(true);
    expect(success.absoluteDistanceErrorMeters).toBe(0);

    const failure = evaluateReachPointOutcome({ x: 8, y: 0, headingRad: 0 }, intent);
    expect(failure.withinSuccessRadius).toBe(false);
    expect(failure.absoluteDistanceErrorMeters).toBeCloseTo(1.8);
  });
});

describe("@modubot/domain direct path result", () => {
  it("builds rotate + straight segments for off-axis target", () => {
    const intent = buildReachPointMissionIntent({
      target: { x: 0, y: 10 },
      startPose: { x: 0, y: 0, headingRad: 0 },
    });

    const path = buildDirectPathResult(intent);
    expect(pathResult2dSchema.parse(path)).toEqual(path);
    expect(path.kind).toBe("direct_path");
    expect(path.distanceToTargetMeters).toBeCloseTo(10);
    expect(path.segments.some((segment) => segment.kind === "rotate_in_place")).toBe(true);
    expect(path.segments.at(-1)?.kind).toBe("straight_drive");
  });

  it("builds straight-only path when target is ahead on heading", () => {
    const path = buildDirectPathResult(reachPoint10mMissionIntent);

    expect(path.segments).toEqual([{ kind: "straight_drive", distanceMeters: 10 }]);
    expect(path.totalDistanceMeters).toBe(10);
  });
});
