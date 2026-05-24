import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simpleCarV1RobotDefinition,
} from "@modubot/domain";
import {
  ModuleScriptParseError,
  ModuleScriptValidationError,
  normalizeLegacyModuleScript,
  validateModuleScript,
} from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { createSimulationContext } from "./context/createSimulationContext.js";
import { runDriveDistanceSimulation } from "./engine/runSimulation.js";
import {
  loadAndValidateReferenceDrive10mModuleScript,
  loadModuleScriptFromJson,
  parseAndValidateModuleScript,
  REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH,
} from "./input/loadModuleScript.js";
import { runReferenceDrive10mSimulation } from "./reference/runReferenceDrive10mSimulation.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("@modubot/sim formal ModuleScript integration", () => {
  it("loads and validates examples/scripts/drive-10m-initial-script.json via @modubot/dsl", () => {
    const script = loadAndValidateReferenceDrive10mModuleScript(
      simpleCarV1RobotDefinition,
      repoRoot,
    );

    expect(script.scriptId).toBe("drive_10m_initial");
    expect(script.robotId).toBe("simple_car_v1");
    expect(script.version).toBe("1.0.0");
    expect(script.commands).toHaveLength(2);
  });

  it("normalizes legacy reference JSON through @modubot/dsl before simulation", () => {
    const raw = JSON.parse(
      readFileSync(join(repoRoot, REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH), "utf8"),
    ) as unknown;

    const script = loadModuleScriptFromJson(raw);

    expect(script.version).toBe("1.0.0");
    expect(validateModuleScript(script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
  });

  it("accepts legacy aliases through DSL normalization", () => {
    const script = loadModuleScriptFromJson({
      scriptId: "alias_test",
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

    expect(script.commands.every((command) => command.op === "ROTATE")).toBe(true);
    expect(
      parseAndValidateModuleScript(normalizeLegacyModuleScript(script), simpleCarV1RobotDefinition),
    ).toEqual(script);
  });

  it("rejects script missing left motor command via DSL validation", () => {
    const script = loadModuleScriptFromJson({
      scriptId: "missing_left",
      robotId: "simple_car_v1",
      commands: [{ moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 }],
    });

    const result = validateModuleScript(script, simpleCarV1RobotDefinition);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === "MISSING_LEFT_MOTOR_COMMAND")).toBe(true);
    }

    expect(() =>
      createSimulationContext({
        robot: simpleCarV1RobotDefinition,
        mission: drive10mMissionIntent,
        world: drive10mWorldDefinition,
        config: drive10mSimulationConfig,
        script,
      }),
    ).toThrow(ModuleScriptValidationError);
  });

  it("rejects unsupported operation and speed above module max via DSL validation", () => {
    const invalidOp = {
      scriptId: "bad_op",
      robotId: "simple_car_v1",
      version: "1.0.0",
      commands: [
        { moduleId: "left_motor", op: "MOVE_TO" as "ROTATE", speed: 0.5, durationMs: 1000 },
        { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
      ],
    };

    expect(() =>
      createSimulationContext({
        robot: simpleCarV1RobotDefinition,
        mission: drive10mMissionIntent,
        world: drive10mWorldDefinition,
        config: drive10mSimulationConfig,
        script: invalidOp,
      }),
    ).toThrow(ModuleScriptValidationError);

    expect(() =>
      parseAndValidateModuleScript(
        {
          scriptId: "overspeed",
          robotId: "simple_car_v1",
          version: "1.0.0",
          commands: [
            { moduleId: "left_motor", op: "ROTATE", speed: 1.5, durationMs: 1000 },
            { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 },
          ],
        },
        simpleCarV1RobotDefinition,
      ),
    ).toThrow(ModuleScriptParseError);
  });

  it("executes formal ModuleScript via runReferenceDrive10mSimulation", () => {
    const output = runReferenceDrive10mSimulation(repoRoot);

    expect(output.result.targetDistanceMeters).toBe(drive10mMissionIntent.distanceMeters);
    expect(output.result.status).toBe("failed");
    expect(output.result.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 10);
    expect(output.reason).toMatch(/Undershoot/i);
    expect(output.telemetry.length).toBeGreaterThan(0);
  });
});

describe("@modubot/sim drive-distance physics", () => {
  it("creates execution context from domain fixtures and formal ModuleScript", () => {
    const script = loadAndValidateReferenceDrive10mModuleScript(
      simpleCarV1RobotDefinition,
      repoRoot,
    );

    const context = createSimulationContext({
      robot: simpleCarV1RobotDefinition,
      mission: drive10mMissionIntent,
      world: drive10mWorldDefinition,
      config: drive10mSimulationConfig,
      script,
    });

    expect(context.targetDistanceMeters).toBe(10);
    expect(context.toleranceMeters).toBe(0.2);
    expect(context.initialBatteryWh).toBe(100);
    expect(context.maxCommandDurationMs).toBe(14_000);
  });

  it("runs reference script and returns domain-shaped SimulationResult", () => {
    const output = runReferenceDrive10mSimulation(repoRoot);

    expect(output.result.targetDistanceMeters).toBe(drive10mMissionIntent.distanceMeters);
    expect(output.result.actualDistanceMeters).toBeGreaterThan(0);
    expect(Number.isFinite(output.result.actualDistanceMeters)).toBe(true);
    expect(output.result.errorMeters).toBe(
      output.result.actualDistanceMeters - drive10mMissionIntent.distanceMeters,
    );
    expect(output.telemetry).toEqual(output.result.telemetry);
    expect(output.telemetry[0]).toMatchObject({
      timeMs: 0,
      x: 0,
      y: 0,
      distanceTravelledMeters: 0,
    });
  });

  it("evaluates success band from MissionIntent, not hardcoded constants", () => {
    const script = parseAndValidateModuleScript(
      {
        scriptId: "test",
        robotId: "simple_car_v1",
        version: "1.0.0",
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: 0.1, durationMs: 1_000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.1, durationMs: 1_000 },
        ],
      },
      simpleCarV1RobotDefinition,
    );

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: drive10mMissionIntent,
      world: drive10mWorldDefinition,
      config: drive10mSimulationConfig,
      script,
    });

    expect(output.result.targetDistanceMeters).toBe(drive10mMissionIntent.distanceMeters);
    expect(output.result.status).toBe("failed");
    expect(output.result.actualDistanceMeters).toBeLessThan(
      drive10mMissionIntent.distanceMeters - drive10mMissionIntent.toleranceMeters,
    );
  });

  it("produces deterministic output for identical input", () => {
    const first = runReferenceDrive10mSimulation(repoRoot);
    const second = runReferenceDrive10mSimulation(repoRoot);

    expect(second.result).toEqual(first.result);
    expect(second.telemetry).toEqual(first.telemetry);
  });
});
