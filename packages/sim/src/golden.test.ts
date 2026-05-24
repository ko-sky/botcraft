import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simulationResultSchema,
  simpleCarV1RobotDefinition,
  telemetryPointSchema,
} from "@modubot/domain";
import { ModuleScriptValidationError } from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { runDriveDistanceSimulation } from "./engine/runSimulation.js";
import { parseAndValidateModuleScript } from "./input/loadModuleScript.js";
import { isWithinTargetBand } from "./result/buildSimulationResult.js";
import { runReferenceDrive10mSimulation } from "./reference/runReferenceDrive10mSimulation.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const goldenPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "./fixtures/reference-drive-10m.golden.json",
);

/** Loads the documented reference script outcome (lazy — used in golden tests). */
export function getReferenceDrive10mDocumentedOutcome() {
  return runReferenceDrive10mSimulation(repoRoot);
}

describe("@modubot/sim golden tests", () => {
  it("same input returns identical result twice", () => {
    const first = runReferenceDrive10mSimulation(repoRoot);
    const second = runReferenceDrive10mSimulation(repoRoot);

    expect(second.result).toEqual(first.result);
    expect(second.telemetry).toEqual(first.telemetry);
    expect(second.telemetryDetails).toEqual(first.telemetryDetails);
  });

  it("simulation emits non-empty telemetry validated against domain schema", () => {
    const output = runReferenceDrive10mSimulation(repoRoot);

    expect(output.telemetry.length).toBeGreaterThan(0);
    expect(output.telemetryDetails.length).toBe(output.telemetry.length);

    for (const point of output.telemetry) {
      telemetryPointSchema.parse(point);
    }

    for (const detail of output.telemetryDetails) {
      expect(detail.leftMotorSpeed).toBeGreaterThanOrEqual(0);
      expect(detail.rightMotorSpeed).toBeGreaterThanOrEqual(0);
      expect(detail.batteryChargePercent).toBeGreaterThanOrEqual(0);
      expect(detail.batteryChargePercent).toBeLessThanOrEqual(100);
    }
  });

  it("result validates against SimulationResult schema", () => {
    const output = runReferenceDrive10mSimulation(repoRoot);

    expect(simulationResultSchema.parse(output.result)).toEqual(output.result);
    expect(output.toleranceMeters).toBe(drive10mMissionIntent.toleranceMeters);
    expect(output.batteryUsedPercent).toBeGreaterThanOrEqual(0);
  });

  it("actual distance is numeric and finite with documented errorMeters", () => {
    const output = runReferenceDrive10mSimulation(repoRoot);

    expect(Number.isFinite(output.result.actualDistanceMeters)).toBe(true);
    expect(output.result.errorMeters).toBe(
      output.result.actualDistanceMeters - output.result.targetDistanceMeters,
    );
  });

  it("status is success only inside tolerance band", () => {
    const output = runReferenceDrive10mSimulation(repoRoot);
    const inBand = isWithinTargetBand(
      output.result.actualDistanceMeters,
      output.result.targetDistanceMeters,
      output.toleranceMeters,
    );

    expect(output.result.status).toBe(inBand ? "success" : "failed");
  });

  it("invalid DSL script fails before simulation via @modubot/dsl validation", () => {
    expect(() =>
      runDriveDistanceSimulation({
        robot: simpleCarV1RobotDefinition,
        mission: drive10mMissionIntent,
        world: drive10mWorldDefinition,
        config: drive10mSimulationConfig,
        script: {
          scriptId: "bad",
          robotId: "simple_car_v1",
          version: "1.0.0",
          commands: [{ moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 }],
        },
      }),
    ).toThrow(ModuleScriptValidationError);
  });

  it("effective max duration accommodates script longer than config cap", () => {
    const script = parseAndValidateModuleScript(
      {
        scriptId: "segmented-long",
        robotId: "simple_car_v1",
        version: "1.0.0",
        commands: [
          { moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 120_000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 120_000 },
          { moduleId: "left_motor", op: "ROTATE", speed: 0.5, durationMs: 20_000 },
          { moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 20_000 },
        ],
      },
      simpleCarV1RobotDefinition,
    );

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: drive10mMissionIntent,
      world: drive10mWorldDefinition,
      config: { ...drive10mSimulationConfig, maxDurationMs: 500 },
      script,
    });

    expect(output.result.durationMs).toBeGreaterThan(500);
    expect(output.result.durationMs).toBe(140_000);
    expect(output.reason).not.toMatch(/maxDurationMs/);
  });

  it("documents reference script outcome and matches committed golden snapshot", () => {
    const output = getReferenceDrive10mDocumentedOutcome();

    expect(["success", "failed"]).toContain(output.result.status);
    if (output.result.status === "failed") {
      expect(output.reason).toBeTruthy();
    }

    const golden = {
      status: output.result.status,
      targetDistanceMeters: output.result.targetDistanceMeters,
      actualDistanceMeters: output.result.actualDistanceMeters,
      errorMeters: output.result.errorMeters,
      durationMs: output.result.durationMs,
      batteryUsedWh: output.result.batteryUsedWh,
      telemetryLength: output.telemetry.length,
      reason: output.reason ?? null,
    };

    if (!process.env.UPDATE_GOLDEN) {
      const committed = JSON.parse(readFileSync(goldenPath, "utf8")) as typeof golden;
      expect(golden).toEqual(committed);
      return;
    }

    writeFileSync(goldenPath, `${JSON.stringify(golden, null, 2)}\n`, "utf8");
  });
});
