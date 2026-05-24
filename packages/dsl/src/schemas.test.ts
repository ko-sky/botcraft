import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  DEFAULT_MODULE_SCRIPT_VERSION,
  moduleCommandSchema,
  moduleScriptSchema,
  safeParseModuleCommand,
  safeParseModuleScript,
} from "./index.js";

const validScript = {
  scriptId: "drive_10m_initial",
  robotId: "simple_car_v1",
  version: "1.0.0",
  commands: [
    { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
    { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
  ],
};

describe("@modubot/dsl schemas", () => {
  it("valid script passes schema validation", () => {
    expect(moduleScriptSchema.safeParse(validScript).success).toBe(true);
  });

  it("empty scriptId fails schema validation", () => {
    expect(moduleScriptSchema.safeParse({ ...validScript, scriptId: "" }).success).toBe(false);
  });

  it("empty commands fail schema validation", () => {
    expect(moduleScriptSchema.safeParse({ ...validScript, commands: [] }).success).toBe(false);
  });

  it("invalid op fails schema validation", () => {
    expect(
      moduleScriptSchema.safeParse({
        ...validScript,
        commands: [{ moduleId: "left_motor", op: "MOVE_TO", speed: 0.5, durationMs: 1000 }],
      }).success,
    ).toBe(false);
  });

  it("speed > 1 fails schema validation", () => {
    expect(
      moduleCommandSchema.safeParse({
        moduleId: "left_motor",
        op: "ROTATE",
        speed: 1.1,
        durationMs: 1000,
      }).success,
    ).toBe(false);
  });

  it("speed < -1 fails schema validation", () => {
    expect(
      moduleCommandSchema.safeParse({
        moduleId: "left_motor",
        op: "ROTATE",
        speed: -1.1,
        durationMs: 1000,
      }).success,
    ).toBe(false);
  });

  it("duration <= 0 fails schema validation", () => {
    expect(
      moduleCommandSchema.safeParse({
        moduleId: "left_motor",
        op: "ROTATE",
        speed: 0.5,
        durationMs: 0,
      }).success,
    ).toBe(false);
  });

  it("safeParseModuleCommand returns parsed command for valid input", () => {
    const result = safeParseModuleCommand(validScript.commands[0]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.command.op).toBe("ROTATE");
    }
  });

  it("reference EPIC-00 script passes after legacy normalization", () => {
    const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
    const raw = JSON.parse(
      readFileSync(join(repoRoot, "examples/scripts/drive-10m-initial-script.json"), "utf8"),
    ) as unknown;

    const parsed = safeParseModuleScript(raw);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.script.version).toBe(DEFAULT_MODULE_SCRIPT_VERSION);
    }
  });
});
