import { describe, expect, it } from "vitest";

import { drive10mBaselineScript } from "../fixtures/drive10mBaseline.js";
import { applyInstructionPatchChanges } from "./applyInstructionPatchChanges.js";

describe("applyInstructionPatchChanges", () => {
  it("applies bounded durationMs changes to motor ROTATE commands", () => {
    const leftCommand = drive10mBaselineScript.commands.find(
      (command) => command.moduleId === "left_motor",
    )!;

    const { patchedScript, patches } = applyInstructionPatchChanges({
      script: drive10mBaselineScript,
      changes: [
        {
          moduleId: "left_motor",
          commandIndex: 0,
          field: "durationMs",
          previousValue: leftCommand.durationMs,
          nextValue: 49_427,
          scaleFactor: 3.531,
        },
        {
          moduleId: "right_motor",
          commandIndex: 1,
          field: "durationMs",
          previousValue: drive10mBaselineScript.commands[1]!.durationMs,
          nextValue: 49_427,
          scaleFactor: 3.531,
        },
      ],
    });

    expect(patchedScript.commands[0]?.durationMs).toBe(49_427);
    expect(patchedScript.commands[1]?.durationMs).toBe(49_427);
    expect(patches).toHaveLength(2);
    expect(patchedScript.scriptId).not.toBe(drive10mBaselineScript.scriptId);
  });
});
