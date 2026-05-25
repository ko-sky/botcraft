import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { simpleCarV1RobotDefinition, type RobotDefinition } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import { parseModuleScript, validateModuleScript } from "./index.js";
import type { ModuleScript } from "./schemas/script.js";
import { MODULE_SCRIPT_VALIDATION_CODES as CODES } from "./validation/issueCodes.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const referenceScriptPath = join(repoRoot, "examples/scripts/drive-10m-initial-script.json");

function driveScript(
  overrides: Partial<ModuleScript> & Pick<ModuleScript, "commands">,
): ModuleScript {
  return {
    scriptId: "test_script",
    robotId: "simple_car_v1",
    version: "1.0.0",
    ...overrides,
  };
}

const slowMotorRobot = {
  ...simpleCarV1RobotDefinition,
  modules: simpleCarV1RobotDefinition.modules.map((module) =>
    module.type === "motor" ? { ...module, maxSpeed: 0.5 } : module,
  ),
} satisfies RobotDefinition;

describe("@modubot/dsl validateModuleScript", () => {
  it("valid drive-10m reference script passes static validation", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const script = parseModuleScript(raw);

    expect(validateModuleScript(script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
  });

  it("robotId mismatch fails with SCRIPT_ROBOT_MISMATCH", () => {
    const result = validateModuleScript(
      driveScript({
        robotId: "other_robot",
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.SCRIPT_ROBOT_MISMATCH)).toBe(true);
    }
  });

  it("unknown module fails with UNKNOWN_MODULE", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          { moduleId: "rear_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const issue = result.issues.find((entry) => entry.code === CODES.UNKNOWN_MODULE);
      expect(issue).toBeDefined();
      expect(issue?.path).toBe("commands[0].moduleId");
      expect(issue?.message).toContain("rear_motor");
    }
  });

  it("missing left motor fails with MISSING_LEFT_MOTOR_COMMAND", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [{ moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 }],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.MISSING_LEFT_MOTOR_COMMAND)).toBe(
        true,
      );
    }
  });

  it("missing right motor fails with MISSING_RIGHT_MOTOR_COMMAND", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [{ moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 }],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.MISSING_RIGHT_MOTOR_COMMAND)).toBe(
        true,
      );
    }
  });

  it("speed exceeding module maxSpeed fails with INVALID_SPEED", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: 0.8, durationMs: 1000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.8, durationMs: 1000 },
        ],
      }),
      slowMotorRobot,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.INVALID_SPEED)).toBe(true);
    }
  });

  it("speed outside DSL range fails with INVALID_SPEED", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: 1.5, durationMs: 1000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.INVALID_SPEED)).toBe(true);
    }
  });

  it("invalid duration fails with INVALID_DURATION", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 0 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.INVALID_DURATION)).toBe(true);
    }
  });

  it("unsupported module type fails with UNSUPPORTED_MODULE_TYPE", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          { moduleId: "battery", op: "ROTATE", speed: 0.5, durationMs: 1000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.UNSUPPORTED_MODULE_TYPE)).toBe(
        true,
      );
    }
  });

  it("incompatible left/right motor durations fail with INCOMPATIBLE_DIFFERENTIAL_PHASES", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 2000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(
        result.issues.some((issue) => issue.code === CODES.INCOMPATIBLE_DIFFERENTIAL_PHASES),
      ).toBe(true);
    }
  });

  it("accepts valid turn-in-place followed by straight drive", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: -0.7, durationMs: 1000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 1000 },
          { moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 2000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 2000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result).toEqual({ ok: true });
  });

  it("unsupported operation fails with UNSUPPORTED_OPERATION", () => {
    const result = validateModuleScript(
      driveScript({
        commands: [
          {
            moduleId: "left_motor",
            op: "MOVE_TO" as "ROTATE",
            speed: 0.5,
            durationMs: 1000,
          },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
        ],
      }),
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === CODES.UNSUPPORTED_OPERATION)).toBe(true);
    }
  });
});
