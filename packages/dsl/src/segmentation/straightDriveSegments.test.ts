import { describe, expect, it } from "vitest";

import { validateModuleScript } from "../validation/validateModuleScript.js";
import { simpleCarV1RobotDefinition } from "@modubot/domain";
import {
  MAX_MOTOR_COMMAND_DURATION_MS,
  buildStraightDriveSegmentCommands,
  getStraightDriveTotalDurationMs,
  parseStraightDriveSegments,
  splitDurationIntoSegments,
  summarizeStraightDriveSegmentation,
} from "./straightDriveSegments.js";
import type { ModuleScript } from "../schemas/script.js";

function segmentedScript(segmentDurationsMs: readonly number[], speed = 0.7): ModuleScript {
  return {
    scriptId: "segmented_test",
    robotId: "simple_car_v1",
    version: "1.0.0",
    commands: buildStraightDriveSegmentCommands({ speed, segmentDurationsMs }),
  };
}

describe("straightDriveSegments", () => {
  it("splitDurationIntoSegments keeps short totals as a single segment", () => {
    expect(splitDurationIntoSegments(14_000)).toEqual([14_000]);
  });

  it("splitDurationIntoSegments splits long totals with remainder", () => {
    expect(splitDurationIntoSegments(140_000)).toEqual([120_000, 20_000]);
    expect(splitDurationIntoSegments(494_330)).toEqual([
      120_000, 120_000, 120_000, 120_000, 14_330,
    ]);
  });

  it("buildStraightDriveSegmentCommands interleaves left/right pairs", () => {
    const commands = buildStraightDriveSegmentCommands({
      speed: 0.7,
      segmentDurationsMs: [120_000, 20_000],
    });

    expect(commands).toHaveLength(4);
    expect(commands[0]?.moduleId).toBe("left_motor");
    expect(commands[1]?.moduleId).toBe("right_motor");
    expect(commands[2]?.durationMs).toBe(20_000);
    expect(commands[3]?.durationMs).toBe(20_000);
  });

  it("summarizeStraightDriveSegmentation reports segment metadata", () => {
    const script = segmentedScript([120_000, 20_000]);
    const summary = summarizeStraightDriveSegmentation(script.commands);

    expect(summary).toEqual({
      segmentCount: 2,
      totalDurationMs: 140_000,
      maxSegmentDurationMs: MAX_MOTOR_COMMAND_DURATION_MS,
      segmented: true,
    });
  });
});

describe("validateModuleScript segmented straight drive", () => {
  it("accepts valid segmented straight-drive script", () => {
    const script = segmentedScript([120_000, 20_000]);
    expect(validateModuleScript(script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
  });

  it("rejects mismatched left/right segment count", () => {
    const script = segmentedScript([120_000, 20_000]);
    script.commands.push({
      moduleId: "left_motor",
      op: "ROTATE",
      speed: 0.7,
      durationMs: 10_000,
    });

    const result = validateModuleScript(script, simpleCarV1RobotDefinition);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === "INCOMPATIBLE_MOTOR_SEGMENT_COUNT")).toBe(
        true,
      );
    }
  });

  it("rejects segment duration above max", () => {
    const script = segmentedScript([121_000]);
    const result = validateModuleScript(script, simpleCarV1RobotDefinition);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === "SEGMENT_DURATION_EXCEEDS_MAX")).toBe(
        true,
      );
    }
  });

  it("rejects invalid operation in segmented script", () => {
    const script = segmentedScript([10_000]);
    script.commands[0] = {
      moduleId: "left_motor",
      op: "MOVE_TO" as "ROTATE",
      speed: 0.7,
      durationMs: 10_000,
    };

    const result = validateModuleScript(script, simpleCarV1RobotDefinition);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === "UNSUPPORTED_OPERATION")).toBe(true);
    }
  });

  it("parseStraightDriveSegments returns null for odd command count", () => {
    const script = segmentedScript([10_000]);
    expect(parseStraightDriveSegments(script.commands)).not.toBeNull();
    expect(
      parseStraightDriveSegments([
        ...script.commands,
        { moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 1_000 },
      ]),
    ).toBeNull();
  });

  it("getStraightDriveTotalDurationMs sums segment durations", () => {
    const script = segmentedScript([120_000, 20_000]);
    expect(getStraightDriveTotalDurationMs(script.commands)).toBe(140_000);
  });
});
