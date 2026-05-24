import { describe, expect, it } from "vitest";

import {
  DRIVE_10M_TOLERANCE_METERS,
  createBaselineUndershootResult,
  createFailedUndershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
} from "./fixtures/drive10mBaseline.js";
import { buildTrainingRun } from "./scoring/buildTrainingRun.js";
import { compareTrainingScores } from "./scoring/compareScores.js";
import { compareTrainingRuns, selectBestRun } from "./scoring/selectBestRun.js";

function buildRun(params: {
  runIndex: number;
  scriptVersion: string;
  result: ReturnType<typeof createBaselineUndershootResult>;
  reason?: string;
}) {
  return buildTrainingRun({
    runId: `run-${params.runIndex}`,
    runIndex: params.runIndex,
    scriptVersion: params.scriptVersion,
    script: drive10mBaselineScript,
    result: params.result,
    targetDistanceMeters: 10,
    toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    ...(params.reason !== undefined ? { reason: params.reason } : {}),
  });
}

describe("@modubot/training selectBestRun", () => {
  it("returns null for an empty run list", () => {
    expect(selectBestRun([])).toBeNull();
  });

  it("selects a closer failed run over the EPIC-06 baseline undershoot", () => {
    const baseline = buildRun({
      runIndex: 0,
      scriptVersion: "v0-baseline",
      result: createBaselineUndershootResult(),
    });
    const closer = buildRun({
      runIndex: 1,
      scriptVersion: "v1-longer-duration",
      result: createFailedUndershootResult({ actualDistanceMeters: 9.5 }),
    });

    const best = selectBestRun([baseline, closer]);

    expect(best?.runIndex).toBe(1);
    expect(best?.scriptVersion).toBe("v1-longer-duration");
    expect(best?.missionStatus).toBe("failed");
  });

  it("selects a successful 10.04 m run over all failed runs", () => {
    const baseline = buildRun({
      runIndex: 0,
      scriptVersion: "v0-baseline",
      result: createBaselineUndershootResult(),
    });
    const closer = buildRun({
      runIndex: 1,
      scriptVersion: "v1-closer",
      result: createFailedUndershootResult({ actualDistanceMeters: 9.5 }),
    });
    const success = buildRun({
      runIndex: 2,
      scriptVersion: "v2-success",
      result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }),
    });

    const best = selectBestRun([baseline, closer, success]);

    expect(best?.runIndex).toBe(2);
    expect(best?.missionStatus).toBe("success");
    expect(best?.score.success).toBe(true);
  });

  it("breaks ties with lower battery usage, then duration, then earlier run index", () => {
    const runLaterIndex = buildRun({
      runIndex: 3,
      scriptVersion: "v3-expensive",
      result: createFailedUndershootResult({
        actualDistanceMeters: 9.5,
        batteryUsedWh: 1.4,
        durationMs: 15_000,
      }),
    });
    const runEarlierIndex = buildRun({
      runIndex: 1,
      scriptVersion: "v1-cheaper",
      result: createFailedUndershootResult({
        actualDistanceMeters: 9.5,
        batteryUsedWh: 0.8,
        durationMs: 13_500,
      }),
    });
    const runSameScoreEarlier = buildRun({
      runIndex: 0,
      scriptVersion: "v0-tie",
      result: createFailedUndershootResult({
        actualDistanceMeters: 9.5,
        batteryUsedWh: 0.8,
        durationMs: 13_500,
      }),
    });

    expect(compareTrainingRuns(runEarlierIndex, runLaterIndex)).toBeGreaterThan(0);
    expect(selectBestRun([runLaterIndex, runEarlierIndex, runSameScoreEarlier])?.runIndex).toBe(0);
  });

  it("compares successful runs by absolute error before battery and duration", () => {
    const nearTarget = buildRun({
      runIndex: 0,
      scriptVersion: "v0-near",
      result: createSuccessfulRunResult({
        actualDistanceMeters: 10.01,
        batteryUsedWh: 1.2,
        durationMs: 15_000,
      }),
    });
    const slightlyFarther = buildRun({
      runIndex: 1,
      scriptVersion: "v1-farther",
      result: createSuccessfulRunResult({
        actualDistanceMeters: 10.15,
        batteryUsedWh: 0.7,
        durationMs: 12_000,
      }),
    });

    expect(compareTrainingScores(nearTarget.score, slightlyFarther.score)).toBeGreaterThan(0);
    expect(selectBestRun([slightlyFarther, nearTarget])?.runIndex).toBe(0);
  });
});
