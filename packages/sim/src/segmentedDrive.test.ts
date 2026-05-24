import {
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simpleCarV1RobotDefinition,
} from "@modubot/domain";
import { parseAndCompileMission } from "@modubot/compiler";
import {
  buildStraightDriveSegmentCommands,
  getStraightDriveTotalDurationMs,
  splitDurationIntoSegments,
} from "@modubot/dsl";
import { validateModuleScript } from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { runDriveDistanceSimulation } from "./engine/runSimulation.js";

describe("@modubot/sim segmented straight drive", () => {
  it("executes segmented 100m compiler script sequentially", () => {
    const compiled = parseAndCompileMission("drive 100 meters", simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    expect(validateModuleScript(compiled.script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
    expect(compiled.script.commands.length).toBeGreaterThan(2);

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: compiled.intent,
      world: drive10mWorldDefinition,
      config: drive10mSimulationConfig,
      script: compiled.script,
    });

    expect(output.result.durationMs).toBe(140_000);
    expect(output.result.actualDistanceMeters).toBeCloseTo(28.3246, 4);
    expect(output.result.batteryUsedWh).toBeGreaterThan(0);
  });

  it("accumulates telemetry and battery across multi-segment tuned duration", () => {
    const totalDurationMs = 494_330;
    const segmentDurationsMs = splitDurationIntoSegments(totalDurationMs);
    const script = {
      scriptId: "segmented_100m_tuned",
      robotId: "simple_car_v1",
      version: "1.0.0",
      commands: buildStraightDriveSegmentCommands({
        speed: 0.7,
        segmentDurationsMs,
      }),
    };

    expect(getStraightDriveTotalDurationMs(script.commands)).toBe(totalDurationMs);
    expect(validateModuleScript(script, simpleCarV1RobotDefinition)).toEqual({ ok: true });

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: {
        ...drive10mMissionIntent,
        distanceMeters: 100,
        toleranceMeters: 0.2,
      },
      world: drive10mWorldDefinition,
      config: drive10mSimulationConfig,
      script,
    });

    expect(output.result.durationMs).toBeGreaterThanOrEqual(totalDurationMs - 20);
    expect(output.result.durationMs).toBeLessThanOrEqual(totalDurationMs);
    expect(output.result.status).toBe("success");
    expect(output.result.actualDistanceMeters).toBeGreaterThanOrEqual(99.8);
    expect(output.result.actualDistanceMeters).toBeLessThanOrEqual(100.2);
    expect(output.result.batteryUsedWh).toBeGreaterThan(0);
    expect(output.telemetry.length).toBeGreaterThan(1);
  });

  it("preserves drive 10m single-segment anchor", () => {
    const compiled = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    expect(compiled.script.commands).toHaveLength(2);

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: compiled.intent,
      world: drive10mWorldDefinition,
      config: drive10mSimulationConfig,
      script: compiled.script,
    });

    expect(output.result.durationMs).toBe(14_000);
    expect(output.result.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 10);
  });
});
