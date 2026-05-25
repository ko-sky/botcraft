import { describe, expect, it } from "vitest";

import {
  centeredStartPose,
  computeAlongTrackProgressMeters,
  computeCrossTrackErrorMeters,
  computeHeadingErrorRad,
  computeReachPointAttemptMetrics,
  computeReachPointPlan,
  normalizeAngleRad,
} from "./world2d/reachPointHelpers.js";

describe("reach point attempt metrics", () => {
  const startPose = centeredStartPose();

  it("computes desired heading toward an off-axis target", () => {
    const intent = {
      type: "reach_point_2d" as const,
      target: { x: 19.84, y: 26.68 },
      startPose,
      toleranceMeters: 0.2,
    };
    const plan = computeReachPointPlan(intent);

    expect(plan.driveDistanceMeters).toBeCloseTo(5.425, 2);
    expect((plan.turnAngleRad * 180) / Math.PI).toBeCloseTo(161.9, 0);
  });

  it("computes along-track progress and cross-track error", () => {
    const desiredHeadingRad = Math.atan2(26.68 - 25, 19.84 - 25);
    const finalPose = { x: 23.541, y: 25.475, headingRad: desiredHeadingRad };

    const alongTrack = computeAlongTrackProgressMeters({
      startPose,
      finalPose,
      desiredHeadingRad,
    });
    const crossTrack = computeCrossTrackErrorMeters({
      startPose,
      finalPose,
      desiredHeadingRad,
    });

    expect(alongTrack).toBeCloseTo(1.534, 2);
    expect(Math.abs(crossTrack)).toBeLessThan(0.5);
  });

  it("computes heading error between desired and actual headings", () => {
    expect(computeHeadingErrorRad(0, Math.PI / 4)).toBeCloseTo(-Math.PI / 4, 5);
    expect(normalizeAngleRad(Math.PI * 2)).toBeCloseTo(0, 5);
  });

  it("builds full attempt metrics from simulation result", () => {
    const intent = {
      type: "reach_point_2d" as const,
      target: { x: 19.84, y: 26.68 },
      startPose,
      toleranceMeters: 0.2,
    };
    const plan = computeReachPointPlan(intent);
    const metrics = computeReachPointAttemptMetrics(intent, {
      actualDistanceMeters: 1.534,
      finalPose: {
        x: 23.541,
        y: 25.475,
        headingRad: plan.desiredHeadingRad,
      },
      distanceToTargetMeters: 3.89,
    });

    expect(metrics.plannedDriveDistanceMeters).toBeCloseTo(5.425, 2);
    expect(metrics.alongTrackProgressMeters).toBeCloseTo(1.534, 2);
    expect(metrics.finalDistanceToTargetMeters).toBeCloseTo(3.89, 2);
    expect(metrics.targetReached).toBe(false);
    expect(Math.abs(metrics.headingErrorRad)).toBeLessThan(0.05);
  });
});
