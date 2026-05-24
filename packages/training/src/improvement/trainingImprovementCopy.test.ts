import { describe, expect, it } from "vitest";

import {
  formatBestImprovementMessage,
  formatImprovementHeadline,
  formatLatestPatchWorseningMessage,
  formatNoFurtherImprovementMessage,
  formatNoImprovementStopMessage,
  formatStopReasonDetail,
  formatStopReasonLabel,
} from "./trainingImprovementCopy.js";

describe("trainingImprovementCopy", () => {
  it("formats positive best improvement", () => {
    expect(formatBestImprovementMessage(2.422)).toBe(
      "Absolute distance error improved by 2.422 m.",
    );
    expect(
      formatImprovementHeadline({
        errorReductionMeters: 2.422,
        latestRunErrorDeltaMeters: 0.005,
      }),
    ).toBe("Absolute distance error improved by 2.422 m.");
  });

  it("formats zero improvement", () => {
    expect(formatNoFurtherImprovementMessage()).toBe("No further improvement above threshold.");
    expect(
      formatImprovementHeadline({
        errorReductionMeters: 0,
        latestRunErrorDeltaMeters: 0,
      }),
    ).toBe("No further improvement above threshold.");
    expect(
      formatNoImprovementStopMessage({
        latestRunErrorDeltaMeters: 0,
        minImprovementMeters: 0.01,
      }),
    ).toBe("No further improvement above threshold.");
  });

  it("formats latest-run worsening and never says improved by negative value", () => {
    const delta = 2.422 - 10.287;

    expect(formatLatestPatchWorseningMessage(delta)).toBe(
      "Last patch worsened absolute error by 7.865 m; best known instruction preserved.",
    );
    expect(
      formatImprovementHeadline({
        errorReductionMeters: 4.168,
        latestRunErrorDeltaMeters: delta,
      }),
    ).toBe(
      "Last patch worsened absolute error by 7.865 m; best known instruction preserved.",
    );
    expect(
      formatNoImprovementStopMessage({
        latestRunErrorDeltaMeters: delta,
        minImprovementMeters: 0.01,
      }),
    ).toBe(
      "Last patch worsened absolute error by 7.865 m; best known instruction preserved.",
    );

    const worseningMessage = formatLatestPatchWorseningMessage(delta);
    expect(worseningMessage).not.toMatch(/improved by -/);
  });

  it("adds stop reason detail when best known was preserved after worsening", () => {
    expect(
      formatStopReasonDetail({
        stopReason: "no_improvement",
        latestRunErrorDeltaMeters: -7.865,
        bestKnownPreserved: true,
      }),
    ).toBe("Latest patch worsened result; selected previous best known instruction.");

    expect(
      formatStopReasonLabel({
        stopReason: "no_improvement",
        latestRunErrorDeltaMeters: -7.865,
        bestKnownPreserved: true,
      }),
    ).toBe(
      "No further improvement possible — Latest patch worsened result; selected previous best known instruction.",
    );
  });

  it("formats best known success without worsening detail", () => {
    expect(
      formatStopReasonLabel({
        stopReason: "success",
        latestRunErrorDeltaMeters: 0.5,
        bestKnownPreserved: false,
      }),
    ).toBe("Mission success inside tolerance band");

    expect(
      formatImprovementHeadline({
        errorReductionMeters: 7.168,
        latestRunErrorDeltaMeters: 0.04,
      }),
    ).toBe("Absolute distance error improved by 7.168 m.");
  });

  it("formats best known failed without worsening detail when latest did not worsen", () => {
    expect(
      formatStopReasonDetail({
        stopReason: "no_improvement",
        latestRunErrorDeltaMeters: 0.002,
        bestKnownPreserved: false,
      }),
    ).toBeNull();

    expect(
      formatStopReasonLabel({
        stopReason: "no_improvement",
        latestRunErrorDeltaMeters: 0.002,
        bestKnownPreserved: false,
      }),
    ).toBe("No further improvement possible");

    expect(
      formatImprovementHeadline({
        errorReductionMeters: 0.005,
        latestRunErrorDeltaMeters: 0.002,
      }),
    ).toBe("No further improvement above threshold.");
  });
});
