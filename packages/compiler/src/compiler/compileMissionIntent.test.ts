import {
  drive10mMissionIntent,
  simpleCarV1RobotDefinition,
  type MissionIntent,
} from "@modubot/domain";
import { describe, expect, it } from "vitest";

import {
  compileMissionIntent,
  DRIVE_DISTANCE_COMPILE_STRATEGY,
  MISSION_COMPILE_CODES,
  REFERENCE_DURATION_MS,
  REFERENCE_MOTOR_SPEED,
} from "../index.js";

describe("compileMissionIntent", () => {
  it("compiles drive10m intent into ModuleScript", () => {
    const result = compileMissionIntent(drive10mMissionIntent, simpleCarV1RobotDefinition);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.script).toMatchObject({
      robotId: "simple_car_v1",
      version: "1.0.0",
      scriptId: "compiled_drive_10m_fwd",
    });
    expect(result.strategy).toEqual(DRIVE_DISTANCE_COMPILE_STRATEGY);
    expect(result.validationResult).toEqual({ ok: true });
    expect(result.notes.some((note) => note.code === "STRAIGHT_DRIVE")).toBe(true);
    expect(result.notes.some((note) => note.code === "ROBOT_VALIDATION")).toBe(true);
  });

  it("includes left and right motor ROTATE commands", () => {
    const result = compileMissionIntent(drive10mMissionIntent, simpleCarV1RobotDefinition);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const left = result.script.commands.find((command) => command.moduleId === "left_motor");
    const right = result.script.commands.find((command) => command.moduleId === "right_motor");

    expect(left).toEqual({
      moduleId: "left_motor",
      op: "ROTATE",
      speed: REFERENCE_MOTOR_SPEED,
      durationMs: REFERENCE_DURATION_MS,
    });
    expect(right).toEqual({
      moduleId: "right_motor",
      op: "ROTATE",
      speed: REFERENCE_MOTOR_SPEED,
      durationMs: REFERENCE_DURATION_MS,
    });
  });

  it("uses matching left/right durations", () => {
    const result = compileMissionIntent(drive10mMissionIntent, simpleCarV1RobotDefinition);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    const [left, right] = result.script.commands;
    expect(left?.durationMs).toBe(right?.durationMs);
    expect(left?.durationMs).toBe(REFERENCE_DURATION_MS);
  });

  it("returns validationResult with ok: true", () => {
    const result = compileMissionIntent(drive10mMissionIntent, simpleCarV1RobotDefinition);

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.validationResult).toEqual({ ok: true });
  });

  it("uses negative motor speed for backward missions", () => {
    const result = compileMissionIntent(
      {
        type: "drive_distance",
        direction: "backward",
        distanceMeters: 5,
        toleranceMeters: 0.2,
      },
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(
      result.script.commands.every((command) => command.speed === -REFERENCE_MOTOR_SPEED),
    ).toBe(true);
    expect(result.notes.some((note) => note.code === "MOTOR_SPEED")).toBe(true);
  });

  it("fails for unsupported mission types", () => {
    const unsupported = {
      type: "turn_in_place",
      angleDegrees: 90,
    } as unknown as MissionIntent;

    const result = compileMissionIntent(unsupported, simpleCarV1RobotDefinition);

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues[0]?.code).toBe(MISSION_COMPILE_CODES.UNSUPPORTED_MISSION_TYPE);
    expect(result.validationResult).toBeUndefined();
  });
});
