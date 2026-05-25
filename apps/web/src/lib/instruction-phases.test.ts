import { describe, expect, it } from "vitest";

import { summarizeInstructionPhases } from "./instruction-phases";

describe("instruction-phases", () => {
  it("summarizes turn and drive phases with total duration", () => {
    const summary = summarizeInstructionPhases([
      { moduleId: "left_motor", op: "ROTATE", speed: -0.7, durationMs: 2095 },
      { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 2095 },
      { moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 7594 },
      { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 7594 },
    ]);

    expect(summary).not.toBeNull();
    expect(summary!.totalDurationMs).toBe(9689);
    expect(summary!.phases[0]?.label).toBe("Differential turn");
    expect(summary!.phases[1]?.label).toBe("Drive forward");
  });
});
