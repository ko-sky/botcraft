import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  drive10mMissionDefinition,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simpleCarV1RobotDefinition,
} from "./fixtures/simpleCar.js";
import { missionDefinitionSchema, missionIntentSchema } from "./schemas/mission.js";
import { robotDefinitionSchema } from "./schemas/robot.js";
import {
  defaultSimulationConfig,
  simulationConfigSchema,
  simulationResultSchema,
  telemetryPointSchema,
} from "./schemas/simulation.js";
import { validationResultSchema } from "./schemas/validation.js";
import { worldDefinitionSchema } from "./schemas/world.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function readExampleJson(relativePath: string): unknown {
  const raw = readFileSync(join(repoRoot, relativePath), "utf8");
  return JSON.parse(raw) as unknown;
}

describe("@modubot/domain fixtures", () => {
  it("validates simple_car_v1 robot fixture", () => {
    expect(robotDefinitionSchema.parse(simpleCarV1RobotDefinition)).toEqual(
      simpleCarV1RobotDefinition,
    );
  });

  it("validates drive_10m mission fixture", () => {
    expect(missionDefinitionSchema.parse(drive10mMissionDefinition)).toEqual(
      drive10mMissionDefinition,
    );
  });

  it("validates drive_10m world fixture", () => {
    expect(worldDefinitionSchema.parse(drive10mWorldDefinition)).toEqual(drive10mWorldDefinition);
  });

  it("exports default simulation config", () => {
    expect(simulationConfigSchema.parse(drive10mSimulationConfig)).toEqual(defaultSimulationConfig);
    expect(defaultSimulationConfig.tickMs).toBe(16);
  });
});

describe("@modubot/domain example JSON compatibility", () => {
  it("parses examples/robots/simple-car-v1.json", () => {
    const example = readExampleJson("examples/robots/simple-car-v1.json");
    const parsed = robotDefinitionSchema.parse(example);

    expect(parsed).toEqual(simpleCarV1RobotDefinition);
  });

  it("parses examples/missions/drive-10m.json", () => {
    const example = readExampleJson("examples/missions/drive-10m.json");
    const parsed = missionDefinitionSchema.parse(example);

    expect(parsed.intent).toEqual(drive10mMissionDefinition.intent);
    expect(missionIntentSchema.parse(parsed.intent)).toEqual(drive10mMissionDefinition.intent);
  });
});

describe("@modubot/domain result shapes", () => {
  it("accepts telemetry and simulation result samples", () => {
    const telemetry = telemetryPointSchema.parse({
      timeMs: 0,
      x: 0,
      y: 0,
      headingRad: 0,
      velocityMps: 0,
      batteryRemainingWh: 100,
      distanceTravelledMeters: 0,
    });

    expect(
      simulationResultSchema.parse({
        status: "success",
        targetDistanceMeters: 10,
        actualDistanceMeters: 10,
        errorMeters: 0,
        durationMs: 14_000,
        batteryUsedWh: 1.5,
        telemetry: [telemetry],
      }),
    ).toMatchObject({ status: "success" });
  });

  it("accepts validation result success and failure shapes", () => {
    expect(validationResultSchema.parse({ ok: true })).toEqual({ ok: true });

    expect(
      validationResultSchema.parse({
        ok: false,
        issues: [{ code: "MOTOR_SPEED_EXCEEDS_MAX", message: "Speed too high" }],
      }),
    ).toMatchObject({ ok: false });
  });
});
