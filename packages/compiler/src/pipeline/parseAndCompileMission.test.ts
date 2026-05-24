import { simpleCarV1RobotDefinition, type RobotDefinition } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import { parseAndCompileMission } from "./parseAndCompileMission.js";

describe("parseAndCompileMission", () => {
  it('"drive 10 meters" returns success', () => {
    const result = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);

    expect(result.status).toBe("success");
  });

  it("includes intent, ModuleScript, and prettyScript on success", () => {
    const result = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);

    expect(result.status).toBe("success");
    if (result.status !== "success") {
      return;
    }

    expect(result.sourceText).toBe("drive 10 meters");
    expect(result.intent).toEqual({
      type: "drive_distance",
      direction: "forward",
      distanceMeters: 10,
      toleranceMeters: 0.2,
    });
    expect(result.script.robotId).toBe("simple_car_v1");
    expect(result.script.commands).toHaveLength(2);
    expect(result.prettyScript).toContain("left_motor.rotate(speed=0.7, durationMs=14000)");
    expect(result.prettyScript).toContain("right_motor.rotate(speed=0.7, durationMs=14000)");
    expect(result.validationResult).toEqual({ ok: true });
    expect(result.notes.length).toBeGreaterThan(0);
    expect(result.strategy.id).toBe("drive_distance_equal_motors_v1");
  });

  it("fails at parse phase for invalid text", () => {
    const result = parseAndCompileMission("rotate 90 degrees", simpleCarV1RobotDefinition);

    expect(result.status).toBe("failed");
    if (result.status !== "failed") {
      return;
    }

    expect(result.phase).toBe("parse");
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.intent).toBeUndefined();
    expect(result.script).toBeUndefined();
  });

  it("fails at validate phase when robot definition is incompatible", () => {
    const robotMissingMotors: RobotDefinition = {
      robotId: "simple_car_v1",
      name: "Broken Car",
      modules: [
        {
          moduleId: "battery",
          type: "battery",
          capacityWh: 100,
        },
      ],
      physics: simpleCarV1RobotDefinition.physics,
    };

    const result = parseAndCompileMission("drive 10 meters", robotMissingMotors);

    expect(result.status).toBe("failed");
    if (result.status !== "failed") {
      return;
    }

    expect(result.phase).toBe("validate");
    expect(result.intent).toBeDefined();
    expect(result.script).toBeDefined();
    expect(result.prettyScript).toBeDefined();
    expect(result.validationResult?.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code.includes("VALIDATION_FAILED"))).toBe(true);
  });
});
