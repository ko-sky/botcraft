import { describe, expect, it } from "vitest";

import {
  DRIVE_10M_TOLERANCE_METERS,
  createBaselineUndershootResult,
  createFailedOvershootResult,
  createFailedUndershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
} from "./fixtures/drive10mBaseline.js";
import { trainingConfigSchema } from "./schemas/config.js";
import { trainingSessionSchema } from "./schemas/session.js";
import { trainingRunSchema } from "./schemas/run.js";
import { buildTrainingRun } from "./scoring/buildTrainingRun.js";
import { computeTrainingScore } from "./scoring/computeScore.js";
import { deriveTrainingMetrics } from "./scoring/deriveMetrics.js";

describe("@modubot/training contracts", () => {
  it("parses training config and session aggregates", () => {
    const config = trainingConfigSchema.parse({
      sessionId: "sess-1",
      robotId: "simple_car_v1",
      sourceText: "drive 10 meters",
      targetDistanceMeters: 10,
      toleranceMeters: 0.2,
      maxRuns: 8,
    });

    const session = trainingSessionSchema.parse({
      sessionId: "sess-1",
      config,
      status: "idle",
      runs: [],
      bestRun: null,
      issues: [],
    });

    expect(session.config.maxRuns).toBe(8);
  });

  it("builds a completed training run record from simulation output", () => {
    const run = buildTrainingRun({
      runId: "run-0",
      runIndex: 0,
      scriptVersion: "v0-baseline",
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
      reason: "Undershoot: travelled 2.832 m, below success band minimum 9.8 m.",
    });

    expect(trainingRunSchema.parse(run)).toEqual(run);
    expect(run.status).toBe("completed");
    expect(run.missionStatus).toBe("failed");
    expect(run.metrics.distanceDeviation).toBe("undershoot");
  });
});

describe("@modubot/training deriveTrainingMetrics", () => {
  it("classifies undershoot, overshoot, and on-target deviation", () => {
    const undershoot = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: 0.2,
    });
    const overshoot = deriveTrainingMetrics({
      result: createFailedOvershootResult({ actualDistanceMeters: 10.5 }),
      targetDistanceMeters: 10,
      toleranceMeters: 0.2,
    });
    const success = deriveTrainingMetrics({
      result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }),
      targetDistanceMeters: 10,
      toleranceMeters: 0.2,
    });

    expect(undershoot.distanceDeviation).toBe("undershoot");
    expect(overshoot.distanceDeviation).toBe("overshoot");
    expect(success.distanceDeviation).toBe("on_target");
    expect(success.missionStatus).toBe("success");
  });
});

describe("@modubot/training computeTrainingScore", () => {
  it("scores undershoot runs with proportional distance penalty", () => {
    const baseline = computeTrainingScore(
      deriveTrainingMetrics({
        result: createBaselineUndershootResult(),
        targetDistanceMeters: 10,
        toleranceMeters: 0.2,
      }),
    );
    const closer = computeTrainingScore(
      deriveTrainingMetrics({
        result: createFailedUndershootResult({ actualDistanceMeters: 9.5 }),
        targetDistanceMeters: 10,
        toleranceMeters: 0.2,
      }),
    );

    expect(baseline.success).toBe(false);
    expect(baseline.distanceDeviation).toBe("undershoot");
    expect(closer.value).toBeGreaterThan(baseline.value);
  });

  it("scores overshoot runs in the failed tier", () => {
    const overshoot = computeTrainingScore(
      deriveTrainingMetrics({
        result: createFailedOvershootResult({ actualDistanceMeters: 10.5 }),
        targetDistanceMeters: 10,
        toleranceMeters: 0.2,
      }),
    );

    expect(overshoot.success).toBe(false);
    expect(overshoot.distanceDeviation).toBe("overshoot");
    expect(overshoot.signedDistanceErrorMeters).toBeGreaterThan(0);
  });

  it("scores successful runs in the success tier above all failed runs", () => {
    const success = computeTrainingScore(
      deriveTrainingMetrics({
        result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }),
        targetDistanceMeters: 10,
        toleranceMeters: 0.2,
      }),
    );
    const baseline = computeTrainingScore(
      deriveTrainingMetrics({
        result: createBaselineUndershootResult(),
        targetDistanceMeters: 10,
        toleranceMeters: 0.2,
      }),
    );

    expect(success.success).toBe(true);
    expect(success.absoluteDistanceErrorMeters).toBeCloseTo(0.04, 5);
    expect(success.value).toBeGreaterThan(baseline.value);
  });

  it("uses battery and duration as secondary penalties within the same tier", () => {
    const cheaper = computeTrainingScore(
      deriveTrainingMetrics({
        result: createFailedUndershootResult({
          actualDistanceMeters: 9.5,
          batteryUsedWh: 0.9,
          durationMs: 13_000,
        }),
        targetDistanceMeters: 10,
        toleranceMeters: 0.2,
      }),
    );
    const costlier = computeTrainingScore(
      deriveTrainingMetrics({
        result: createFailedUndershootResult({
          actualDistanceMeters: 9.5,
          batteryUsedWh: 1.5,
          durationMs: 16_000,
        }),
        targetDistanceMeters: 10,
        toleranceMeters: 0.2,
      }),
    );

    expect(cheaper.value).toBeGreaterThan(costlier.value);
  });
});
