import { describe, expect, it } from "vitest";

import type { ModuleCommand } from "../schemas/commands.js";
import { summarizeInstructionPhases } from "./instructionPhaseView.js";

describe("instructionPhaseView", () => {
  it("summarizes turn and drive phases with total duration", () => {
    const commands: ModuleCommand[] = [
      { moduleId: "left_motor", op: "ROTATE", speed: -0.7, durationMs: 2095 },
      { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 2095 },
      { moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 7594 },
      { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 7594 },
    ];

    const summary = summarizeInstructionPhases(commands);

    expect(summary).not.toBeNull();
    expect(summary!.phaseCount).toBe(2);
    expect(summary!.turnDurationMs).toBe(2095);
    expect(summary!.driveDurationMs).toBe(7594);
    expect(summary!.totalDurationMs).toBe(9689);
    expect(summary!.phases[0]?.label).toBe("Differential turn");
    expect(summary!.phases[1]?.label).toBe("Drive forward");
  });
});
