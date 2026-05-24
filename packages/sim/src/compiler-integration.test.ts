import {
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simulationResultSchema,
  simpleCarV1RobotDefinition,
} from "@modubot/domain";
import { parseAndCompileMission } from "@modubot/compiler";
import { validateModuleScript } from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { runDriveDistanceSimulation } from "./engine/runSimulation.js";

const MISSION_TEXT = "drive 10 meters";

/**
 * EPIC-05 smoke: compiler output must be executable by the simulation core.
 * Undershoot on the 10 m target is expected — the naive baseline script is not tuned to pass.
 */
describe("@modubot/sim compiler integration", () => {
  it("runs a compiler-generated ModuleScript through drive-distance simulation", () => {
    const compiled = parseAndCompileMission(MISSION_TEXT, simpleCarV1RobotDefinition);

    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    expect(validateModuleScript(compiled.script, simpleCarV1RobotDefinition)).toEqual({ ok: true });

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: compiled.intent,
      world: drive10mWorldDefinition,
      config: drive10mSimulationConfig,
      script: compiled.script,
    });

    expect(simulationResultSchema.parse(output.result)).toEqual(output.result);
    expect(output.result.status).toBe("failed");
    expect(output.result.targetDistanceMeters).toBe(10);
    expect(output.result.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 10);
    expect(output.result.durationMs).toBe(14_000);
    expect(output.reason).toMatch(/Undershoot/i);
    expect(output.telemetry.length).toBe(876);
  });

  it("compiled parse+sim flow is deterministic", () => {
    const runOnce = () => {
      const compiled = parseAndCompileMission(MISSION_TEXT, simpleCarV1RobotDefinition);
      if (compiled.status !== "success") {
        throw new Error("Expected successful compile");
      }

      return runDriveDistanceSimulation({
        robot: simpleCarV1RobotDefinition,
        mission: compiled.intent,
        world: drive10mWorldDefinition,
        config: drive10mSimulationConfig,
        script: compiled.script,
      });
    };

    const first = runOnce();
    const second = runOnce();

    expect(second.result).toEqual(first.result);
    expect(second.telemetry).toEqual(first.telemetry);
    expect(second.telemetryDetails).toEqual(first.telemetryDetails);
  });

  it("documents that compiled drive-10m baseline undershoots the mission target", () => {
    const compiled = parseAndCompileMission(MISSION_TEXT, simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    expect(compiled.intent).toEqual(drive10mMissionIntent);

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: compiled.intent,
      world: drive10mWorldDefinition,
      config: drive10mSimulationConfig,
      script: compiled.script,
    });

    expect(output.result.status).toBe("failed");
    expect(output.result.actualDistanceMeters).toBeLessThan(
      drive10mMissionIntent.distanceMeters - drive10mMissionIntent.toleranceMeters,
    );
  });
});
