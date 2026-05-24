import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { simpleCarV1RobotDefinition } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_MODULE_SCRIPT_VERSION,
  normalizeLegacyModuleScript,
  parseModuleScript,
  validateModuleScript,
} from "./index.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const referenceScriptPath = join(repoRoot, "examples/scripts/drive-10m-initial-script.json");

describe("@modubot/dsl legacy reference script compatibility", () => {
  it("normalizes examples/scripts/drive-10m-initial-script.json", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const normalized = normalizeLegacyModuleScript(raw);

    expect(normalized.scriptId).toBe("drive_10m_initial");
    expect(normalized.robotId).toBe("simple_car_v1");
    expect(normalized.version).toBe(DEFAULT_MODULE_SCRIPT_VERSION);
    expect(normalized.commands).toEqual([
      { moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 14_000 },
      { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 14_000 },
    ]);
  });

  it("parseModuleScript(normalizeLegacyModuleScript(input)) yields ModuleScript", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const script = parseModuleScript(normalizeLegacyModuleScript(raw));

    expect(script.scriptId).toBe("drive_10m_initial");
    expect(script.robotId).toBe("simple_car_v1");
    expect(script.version).toBe("1.0.0");
    expect(script.commands).toHaveLength(2);
    expect(script.commands.every((command) => command.op === "ROTATE")).toBe(true);
  });

  it("normalized reference script passes static validation against simple_car_v1", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const script = parseModuleScript(normalizeLegacyModuleScript(raw));

    expect(validateModuleScript(script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
  });

  it("parseModuleScript loads reference script directly via built-in normalization", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;

    expect(parseModuleScript(raw).commands).toHaveLength(2);
  });

  it("maps legacy command aliases operation, module_id, and duration_ms", () => {
    const normalized = normalizeLegacyModuleScript({
      scriptId: "legacy",
      robotId: "simple_car_v1",
      commands: [
        {
          module_id: "left_motor",
          operation: "ROTATE",
          speed: 0.5,
          duration_ms: 1000,
        },
        {
          module_id: "right_motor",
          operation: "ROTATE",
          speed: 0.5,
          duration_ms: 1000,
        },
      ],
    });

    expect(normalized.commands).toEqual([
      { moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
      { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
    ]);

    expect(parseModuleScript(normalized).commands[0]?.durationMs).toBe(1000);
  });

  it("normalization is idempotent on already-canonical scripts", () => {
    const raw = JSON.parse(readFileSync(referenceScriptPath, "utf8")) as unknown;
    const once = normalizeLegacyModuleScript(raw);
    const twice = normalizeLegacyModuleScript(once);

    expect(twice).toEqual(once);
  });
});
