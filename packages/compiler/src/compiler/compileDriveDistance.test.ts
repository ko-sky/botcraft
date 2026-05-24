import { simpleCarV1RobotDefinition } from "@modubot/domain";
import { MAX_MOTOR_COMMAND_DURATION_MS } from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { REFERENCE_DURATION_MS } from "../constants.js";
import { compileDriveDistanceMission } from "./compileDriveDistance.js";

describe("compileDriveDistanceMission segmentation", () => {
  it("keeps drive 10m as a single segment pair", () => {
    const output = compileDriveDistanceMission(
      {
        type: "drive_distance",
        direction: "forward",
        distanceMeters: 10,
        toleranceMeters: 0.2,
      },
      simpleCarV1RobotDefinition,
    );

    expect(output.script.commands).toHaveLength(2);
    expect(
      output.script.commands.every((command) => command.durationMs === REFERENCE_DURATION_MS),
    ).toBe(true);
    expect(output.notes.some((note) => note.code === "DURATION_SEGMENTED")).toBe(false);
  });

  it("segments drive 100m into valid synchronized pairs", () => {
    const output = compileDriveDistanceMission(
      {
        type: "drive_distance",
        direction: "forward",
        distanceMeters: 100,
        toleranceMeters: 0.2,
      },
      simpleCarV1RobotDefinition,
    );

    expect(output.script.commands).toHaveLength(4);
    expect(output.notes.some((note) => note.code === "DURATION_SEGMENTED")).toBe(true);

    const leftCommands = output.script.commands.filter(
      (command) => command.moduleId === "left_motor",
    );
    const rightCommands = output.script.commands.filter(
      (command) => command.moduleId === "right_motor",
    );

    expect(leftCommands).toHaveLength(2);
    expect(rightCommands).toHaveLength(2);
    expect(leftCommands.map((command) => command.durationMs)).toEqual([120_000, 20_000]);
    expect(rightCommands.map((command) => command.durationMs)).toEqual([120_000, 20_000]);

    for (const command of output.script.commands) {
      expect(command.durationMs).toBeLessThanOrEqual(MAX_MOTOR_COMMAND_DURATION_MS);
    }
  });
});
