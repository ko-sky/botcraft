import { describe, expect, it } from "vitest";

import {
  buildTrainingImprovementSummary,
  trainingImprovementSummarySchema,
} from "./trainingApi.js";

describe("buildTrainingImprovementSummary", () => {
  const baseRun = {
    runId: "run-0",
    runIndex: 0,
    scriptVersion: "v0",
    script: { scriptId: "s0", version: "v0", commands: [] },
    missionStatus: "failed" as const,
    metrics: {
      actualDistanceMeters: 2.832,
      errorMeters: -7.168,
      absoluteDistanceErrorMeters: 7.168,
      durationMs: 14_000,
    },
    score: { value: 100, breakdown: {} },
    telemetrySummary: {
      sampleCount: 1,
      durationMs: 14_000,
      finalDistanceMeters: 2.832,
    },
    reason: null,
  };

  it("distinguishes best improvement from latest-run worsening", () => {
    const runs = [
      baseRun,
      {
        ...baseRun,
        runId: "run-1",
        runIndex: 1,
        metrics: {
          actualDistanceMeters: 7.578,
          errorMeters: -2.422,
          absoluteDistanceErrorMeters: 2.422,
          durationMs: 37_466,
        },
      },
      {
        ...baseRun,
        runId: "run-2",
        runIndex: 2,
        metrics: {
          actualDistanceMeters: 10.287,
          errorMeters: 0.287,
          absoluteDistanceErrorMeters: 10.287,
          durationMs: 100_272,
        },
      },
    ] as const;

    const summary = buildTrainingImprovementSummary({
      runs,
      bestRun: {
        runId: "run-1",
        runIndex: 1,
        scriptVersion: "v0",
        missionStatus: "failed",
        selectionReason: "Lowest absolute distance error",
      },
    });

    expect(() => trainingImprovementSummarySchema.parse(summary)).not.toThrow();
    expect(summary.errorReductionMeters).toBeCloseTo(4.746, 3);
    expect(summary.latestRunErrorDeltaMeters).toBeCloseTo(-7.865, 3);
    expect(summary.bestKnownPreserved).toBe(true);
    expect(summary.improvementHeadline).toBe(
      "Last patch worsened absolute error by 7.865 m; best known instruction preserved.",
    );
    expect(summary.improvementHeadline).not.toMatch(/improved by -/);
  });

  it("reports positive best improvement when latest run also improved", () => {
    const runs = [
      baseRun,
      {
        ...baseRun,
        runId: "run-1",
        runIndex: 1,
        missionStatus: "success" as const,
        metrics: {
          actualDistanceMeters: 10.04,
          errorMeters: 0.04,
          absoluteDistanceErrorMeters: 0.04,
          durationMs: 50_000,
        },
      },
    ] as const;

    const summary = buildTrainingImprovementSummary({
      runs,
      bestRun: {
        runId: "run-1",
        runIndex: 1,
        scriptVersion: "v0",
        missionStatus: "success",
        selectionReason: "Mission success",
      },
    });

    expect(summary.reachedTarget).toBe(true);
    expect(summary.bestKnownPreserved).toBe(false);
    expect(summary.improvementHeadline).toBe("Absolute distance error improved by 7.128 m.");
  });
});
