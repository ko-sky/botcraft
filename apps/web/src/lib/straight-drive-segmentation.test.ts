import { describe, expect, it } from "vitest";

import {
  formatPerModuleSegmentCommands,
  formatStraightDriveSegmentationSummary,
  summarizeStraightDriveSegmentation,
} from "./straight-drive-segmentation";

describe("straight-drive-segmentation", () => {
  it("summarizes segmented script metadata", () => {
    const commands = [
      { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 120_000 },
      { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 120_000 },
      { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 20_000 },
      { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 20_000 },
    ];

    const summary = summarizeStraightDriveSegmentation(commands);

    expect(summary).toEqual({
      segmentCount: 2,
      totalDurationMs: 140_000,
      maxSegmentDurationMs: 120_000,
      segmented: true,
    });
    expect(formatStraightDriveSegmentationSummary(summary)).toBe("2 movement segments");
  });

  it("formats per-module segment sequence", () => {
    const commands = [
      { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 120_000 },
      { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 120_000 },
      { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 20_000 },
      { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 20_000 },
    ];

    expect(formatPerModuleSegmentCommands(commands)).toContain("segment 1:");
    expect(formatPerModuleSegmentCommands(commands)).toContain("segment 2:");
  });
});
