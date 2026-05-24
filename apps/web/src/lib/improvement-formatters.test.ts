import { describe, expect, it } from "vitest";

import {
  formatImprovementSummaryCopy,
  formatStopReason,
  formatStopReasonDetail,
} from "./improvement-formatters";
import type { TrainingRunSuccessData } from "./training-api";

function buildSummary(
  overrides: Partial<TrainingRunSuccessData["improvementSummary"]> = {},
): TrainingRunSuccessData["improvementSummary"] {
  return {
    initialAbsoluteErrorMeters: 7.168,
    bestAbsoluteErrorMeters: 2.422,
    errorReductionMeters: 4.746,
    reachedTarget: false,
    runCount: 3,
    latestRunErrorDeltaMeters: -7.865,
    bestKnownPreserved: true,
    improvementHeadline:
      "Last patch worsened absolute error by 7.865 m; best known instruction preserved.",
    ...overrides,
  };
}

describe("improvement-formatters", () => {
  it("formats positive improvement headline", () => {
    const summary = buildSummary({
      errorReductionMeters: 2.422,
      latestRunErrorDeltaMeters: 0.04,
      bestKnownPreserved: false,
      reachedTarget: true,
      improvementHeadline: "Absolute distance error improved by 2.422 m.",
    });

    expect(formatImprovementSummaryCopy(summary)).toBe(
      "Absolute distance error improved by 2.422 m.",
    );
    expect(formatStopReason("success", summary)).toBe(
      "Mission success inside tolerance band",
    );
  });

  it("formats zero improvement headline", () => {
    const summary = buildSummary({
      errorReductionMeters: 0,
      latestRunErrorDeltaMeters: 0,
      bestKnownPreserved: false,
      improvementHeadline: "No further improvement above threshold.",
    });

    expect(formatImprovementSummaryCopy(summary)).toBe(
      "No further improvement above threshold.",
    );
    expect(formatStopReasonDetail("no_improvement", summary)).toBeNull();
  });

  it("formats latest-run worsening headline and stop reason detail", () => {
    const summary = buildSummary();

    expect(formatImprovementSummaryCopy(summary)).toBe(
      "Last patch worsened absolute error by 7.865 m; best known instruction preserved.",
    );
    expect(formatImprovementSummaryCopy(summary)).not.toMatch(/improved by -/);
    expect(formatStopReasonDetail("no_improvement", summary)).toBe(
      "Latest patch worsened result; selected previous best known instruction.",
    );
    expect(formatStopReason("no_improvement", summary)).toBe(
      "No further improvement possible — Latest patch worsened result; selected previous best known instruction.",
    );
  });

  it("formats best known failed without worsening detail", () => {
    const summary = buildSummary({
      errorReductionMeters: 0.005,
      latestRunErrorDeltaMeters: 0.002,
      bestKnownPreserved: false,
      improvementHeadline: "No further improvement above threshold.",
    });

    expect(formatImprovementSummaryCopy(summary)).toBe(
      "No further improvement above threshold.",
    );
    expect(formatStopReason("no_improvement", summary)).toBe(
      "No further improvement possible",
    );
  });

  it("formats best known success", () => {
    const summary = buildSummary({
      errorReductionMeters: 7.168,
      latestRunErrorDeltaMeters: 0.04,
      bestKnownPreserved: false,
      reachedTarget: true,
      improvementHeadline: "Absolute distance error improved by 7.168 m.",
    });

    expect(formatImprovementSummaryCopy(summary)).toBe(
      "Absolute distance error improved by 7.168 m.",
    );
    expect(formatStopReason("success", summary)).toBe(
      "Mission success inside tolerance band",
    );
  });
});
