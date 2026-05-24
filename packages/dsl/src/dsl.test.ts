import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { simpleCarV1RobotDefinition } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import {
  assertValidModuleScript,
  ModuleScriptParseError,
  ModuleScriptValidationError,
  normalizeLegacyModuleScript,
  parseModuleScript,
  prettyPrintModuleScript,
  safeParseModuleScript,
  validateModuleScript,
} from "./index.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const referenceScriptPath = join(repoRoot, "examples/scripts/drive-10m-initial-script.json");

describe("@modubot/dsl ModuleScript", () => {
  it("parses the EPIC-00 drive-10m reference script", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const script = parseModuleScript(raw);

    expect(script.scriptId).toBe("drive_10m_initial");
    expect(script.robotId).toBe("simple_car_v1");
    expect(script.version).toBe("1.0.0");
    expect(script.commands).toHaveLength(2);
    expect(script.commands[0]).toEqual({
      moduleId: "left_motor",
      op: "ROTATE",
      speed: 0.7,
      durationMs: 14_000,
    });
  });

  it("accepts legacy operation and module_id aliases", () => {
    const parsed = safeParseModuleScript({
      scriptId: "legacy",
      robotId: "simple_car_v1",
      version: "1.0.0",
      commands: [
        {
          module_id: "left_motor",
          operation: "ROTATE",
          speed: 0.5,
          durationMs: 1000,
        },
        {
          module_id: "right_motor",
          operation: "ROTATE",
          speed: 0.5,
          durationMs: 1000,
        },
      ],
    });

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.script.commands[0]?.moduleId).toBe("left_motor");
      expect(parsed.script.commands[0]?.op).toBe("ROTATE");
    }
  });

  it("safeParseModuleScript returns issues for invalid input", () => {
    const parsed = safeParseModuleScript({ scriptId: "", robotId: "x", commands: [] });

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.issues.length).toBeGreaterThan(0);
    }
  });

  it("parseModuleScript throws ModuleScriptParseError on invalid input", () => {
    expect(() => parseModuleScript(null)).toThrow(ModuleScriptParseError);
  });

  it("validateModuleScript passes for reference script and simple_car_v1", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const script = parseModuleScript(raw);
    const result = validateModuleScript(script, simpleCarV1RobotDefinition);

    expect(result).toEqual({ ok: true });
  });

  it("validateModuleScript reports robot mismatch and missing motors", () => {
    const result = validateModuleScript(
      {
        scriptId: "bad",
        robotId: "other_robot",
        version: "1.0.0",
        commands: [{ moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 }],
      },
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === "SCRIPT_ROBOT_MISMATCH")).toBe(true);
      expect(result.issues.some((issue) => issue.code === "MISSING_RIGHT_MOTOR_COMMAND")).toBe(
        true,
      );
    }
  });

  it("assertValidModuleScript throws ModuleScriptValidationError", () => {
    expect(() =>
      assertValidModuleScript(
        {
          scriptId: "bad",
          robotId: "simple_car_v1",
          version: "1.0.0",
          commands: [{ moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 }],
        },
        simpleCarV1RobotDefinition,
      ),
    ).toThrow(ModuleScriptValidationError);
  });

  it("prettyPrintModuleScript renders hardware-facing command lines", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const script = parseModuleScript(raw);
    const printed = prettyPrintModuleScript(script);

    expect(printed).toContain("# scriptId: drive_10m_initial");
    expect(printed).toContain("# robotId: simple_car_v1");
    expect(printed).toContain("# version: 1.0.0");
    expect(printed).toContain("left_motor.rotate(speed=0.7, durationMs=14000)");
    expect(printed).toContain("right_motor.rotate(speed=0.7, durationMs=14000)");
  });

  it("normalizeLegacyModuleScript is exported for compatibility pipelines", () => {
    const normalized = normalizeLegacyModuleScript({
      commands: [{ module_id: "left_motor", operation: "ROTATE", duration_ms: 500, speed: 0.5 }],
    });

    expect(normalized.commands).toEqual([
      { moduleId: "left_motor", op: "ROTATE", durationMs: 500, speed: 0.5 },
    ]);
  });
});
