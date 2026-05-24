import { describe, expect, it } from "vitest";

import {
  buildAttemptPathFromRun,
  buildAttemptPathsFromRuns,
  resolveAttemptEndPoint,
  resolveDefaultSelectedAttemptId,
} from "./attempt-paths";
import { MISSION_MAP_START } from "./mission-map";
import type { TrainingRunRecord } from "./training-api";

function makeRun(
  overrides: Partial<TrainingRunRecord> & Pick<TrainingRunRecord, "runId" | "runIndex">,
): TrainingRunRecord {
  return {
    scriptVersion: "v1",
    script: { scriptId: "s1", robotId: "r1", version: "v1", commands: [] },
    status: "completed",
    metrics: {
      missionStatus: "failed",
      targetDistanceMeters: 10,
      toleranceMeters: 0.2,
      actualDistanceMeters: 8,
      errorMeters: -2,
      absoluteDistanceErrorMeters: 2,
      distanceDeviation: "undershoot",
      durationMs: 1200,
      batteryUsedWh: 0.5,
    },
    score: {
      value: 800,
      success: false,
      absoluteDistanceErrorMeters: 2,
      signedDistanceErrorMeters: -2,
    },
    missionStatus: "failed",
    reason: null,
    telemetrySummary: {
      sampleCount: 12,
      durationMs: 1200,
      finalDistanceMeters: 8,
    },
    ...overrides,
  };
}

describe("attempt-paths", () => {
  it("resolves end point on +X axis from actual distance", () => {
    expect(resolveAttemptEndPoint(8)).toEqual({ x: 8, y: 0 });
  });

  it("builds path from training run", () => {
    const run = makeRun({ runId: "run-a", runIndex: 0 });
    const path = buildAttemptPathFromRun(run, "run-a");

    expect(path.start).toEqual(MISSION_MAP_START);
    expect(path.end).toEqual({ x: 8, y: 0 });
    expect(path.isBest).toBe(true);
  });

  it("builds paths for all runs and defaults selection to best", () => {
    const runs = [
      makeRun({
        runId: "run-0",
        runIndex: 0,
        metrics: { ...makeRun({ runId: "x", runIndex: 0 }).metrics, actualDistanceMeters: 7 },
      }),
      makeRun({
        runId: "run-1",
        runIndex: 1,
        metrics: { ...makeRun({ runId: "x", runIndex: 0 }).metrics, actualDistanceMeters: 9 },
      }),
    ];

    const paths = buildAttemptPathsFromRuns(runs, "run-1");
    expect(paths).toHaveLength(2);
    expect(paths[1]?.isBest).toBe(true);
    expect(resolveDefaultSelectedAttemptId(runs, "run-1")).toBe("run-1");
  });

  it("falls back to last run when best is unknown", () => {
    const runs = [
      makeRun({ runId: "run-0", runIndex: 0 }),
      makeRun({ runId: "run-1", runIndex: 1 }),
    ];
    expect(resolveDefaultSelectedAttemptId(runs, null)).toBe("run-1");
  });
});
