import { describe, expect, it } from "vitest";

import {
  buildAttemptPathFromRun,
  buildAttemptPathsFromRuns,
  filterAttemptPathsForDisplay,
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
      telemetrySampleCount: 12,
      reason: null,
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
  it("resolves end point on +X axis from actual distance when no final pose", () => {
    const run = makeRun({ runId: "run-a", runIndex: 0 });
    expect(resolveAttemptEndPoint(run)).toEqual({ x: 33, y: 25 });
  });

  it("prefers final pose from reach-point metrics", () => {
    const run = makeRun({
      runId: "run-a",
      runIndex: 0,
      metrics: {
        ...makeRun({ runId: "x", runIndex: 0 }).metrics,
        finalPosition: { x: 30, y: 28 },
        distanceToTargetMeters: 2.5,
      },
    });

    expect(resolveAttemptEndPoint(run)).toEqual({ x: 30, y: 28 });
  });

  it("builds path from training run", () => {
    const run = makeRun({ runId: "run-a", runIndex: 0 });
    const path = buildAttemptPathFromRun(run, "run-a");

    expect(path.start).toEqual(MISSION_MAP_START);
    expect(path.end).toEqual({ x: 33, y: 25 });
    expect(path.isBest).toBe(true);
    expect(path.isCurrent).toBe(false);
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
    expect(paths[1]?.isCurrent).toBe(true);
    expect(resolveDefaultSelectedAttemptId(runs, "run-1")).toBe("run-1");
  });

  it("falls back to last run when best is unknown", () => {
    const runs = [
      makeRun({ runId: "run-0", runIndex: 0 }),
      makeRun({ runId: "run-1", runIndex: 1 }),
    ];
    expect(resolveDefaultSelectedAttemptId(runs, null)).toBe("run-1");
  });

  it("keeps selected, best, current, and recent paths by default", () => {
    const runs = Array.from({ length: 30 }, (_, index) =>
      makeRun({ runId: `run-${index}`, runIndex: index }),
    );
    const paths = buildAttemptPathsFromRuns(runs, "run-2", "run-29");

    const visible = filterAttemptPathsForDisplay(paths, {
      selectedAttemptId: "run-1",
      currentAttemptId: "run-29",
      showBest: true,
      showCurrent: true,
      showRecent: true,
      showAll: false,
    });

    expect(visible.some((path) => path.runId === "run-1")).toBe(true);
    expect(visible.some((path) => path.runId === "run-2")).toBe(true);
    expect(visible.some((path) => path.runId === "run-29")).toBe(true);
    expect(visible.some((path) => path.runId === "run-9")).toBe(false);
    expect(visible.some((path) => path.runId === "run-10")).toBe(true);
  });

  it("can expose all attempts for explicit all-attempt mode", () => {
    const runs = Array.from({ length: 30 }, (_, index) =>
      makeRun({ runId: `run-${index}`, runIndex: index }),
    );
    const paths = buildAttemptPathsFromRuns(runs, "run-2", "run-29");

    expect(
      filterAttemptPathsForDisplay(paths, {
        selectedAttemptId: null,
        currentAttemptId: "run-29",
        showBest: false,
        showCurrent: false,
        showRecent: false,
        showAll: true,
      }),
    ).toHaveLength(30);
  });
});
