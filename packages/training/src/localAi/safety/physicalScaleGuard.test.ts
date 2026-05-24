import { describe, expect, it } from "vitest";

import type { TrainingMetrics } from "../../schemas/metrics.js";
import {
  EPIC091_HEURISTIC_SCALE_AFTER_RUN_1,
  EPIC091_OBSERVED_SCALE,
} from "../diagnosis/drive10mScalingFixtures.js";
import {
  computeExpectedProportionalScale,
  evaluatePhysicalScaleGuard,
} from "./physicalScaleGuard.js";

function undershootMetrics(actualDistanceMeters: number): TrainingMetrics {
  return {
    missionStatus: "failed",
    targetDistanceMeters: 10,
    toleranceMeters: 0.2,
    actualDistanceMeters,
    errorMeters: actualDistanceMeters - 10,
    absoluteDistanceErrorMeters: Math.abs(actualDistanceMeters - 10),
    distanceDeviation: "undershoot",
    durationMs: 14_000,
    batteryUsedWh: 1,
    telemetrySampleCount: 0,
    reason: "Undershoot",
  };
}

describe("evaluatePhysicalScaleGuard", () => {
  it("flags repeated ~2.677x scale after 7.578 m undershoot as unsafe", () => {
    const evaluation = evaluatePhysicalScaleGuard({
      aiScale: EPIC091_OBSERVED_SCALE,
      metrics: undershootMetrics(7.578),
    });

    expect(evaluation.applies).toBe(true);
    expect(evaluation.safe).toBe(false);
    expect(evaluation.expectedScale).toBeCloseTo(EPIC091_HEURISTIC_SCALE_AFTER_RUN_1, 3);
    expect(evaluation.ratioFromExpected).toBeGreaterThan(1.75);
  });

  it("accepts heuristic-like scale after run 2", () => {
    const evaluation = evaluatePhysicalScaleGuard({
      aiScale: EPIC091_HEURISTIC_SCALE_AFTER_RUN_1,
      metrics: undershootMetrics(7.578),
    });

    expect(evaluation.safe).toBe(true);
  });

  it("does not apply to on_target metrics", () => {
    const evaluation = evaluatePhysicalScaleGuard({
      aiScale: 2.5,
      metrics: {
        ...undershootMetrics(9.999),
        distanceDeviation: "on_target",
        missionStatus: "success",
      },
    });

    expect(evaluation.applies).toBe(false);
    expect(evaluation.safe).toBe(true);
  });

  it("computeExpectedProportionalScale uses epsilon for zero actual", () => {
    expect(
      computeExpectedProportionalScale({
        actualDistanceMeters: 0,
        targetDistanceMeters: 10,
      }),
    ).toBeGreaterThan(0);
  });
});
