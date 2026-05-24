import { drive10mMissionIntent, simpleCarV1RobotDefinition } from "@modubot/domain";
import { parseAndCompileMission } from "@modubot/compiler";
import { describe, expect, it } from "vitest";

import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { loadEnv } from "../config/env.js";
import { runSimulationSmoke } from "./simulation.js";
import { buildServer } from "../server.js";

function compileDrive10mScript() {
  const compiled = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);
  expect(compiled.status).toBe("success");
  if (compiled.status !== "success") {
    throw new Error("Expected compiled drive 10m script");
  }

  return compiled;
}

describe("@modubot/api product simulation run", () => {
  it("POST /simulation/run executes compiled drive-10m script and returns honest undershoot", async () => {
    const compiled = compileDrive10mScript();
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/simulation/run",
      payload: {
        intent: compiled.intent,
        script: compiled.script,
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      requestId: string;
      data: {
        robotId: string;
        intent: typeof drive10mMissionIntent;
        script: { commands: { moduleId: string }[] };
        simulation: {
          result: {
            status: string;
            targetDistanceMeters: number;
            actualDistanceMeters: number;
            errorMeters: number;
            durationMs: number;
            batteryUsedWh: number;
            telemetry: unknown[];
          };
          telemetrySummary: {
            sampleCount: number;
            finalDistanceMeters: number;
          };
          toleranceMeters: number;
          batteryUsedPercent: number;
          reason: string | null;
          telemetry?: unknown[];
        };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.robotId).toBe("simple_car_v1");
    expect(body.data.intent).toEqual(drive10mMissionIntent);
    expect(body.data.simulation.result.status).toBe("failed");
    expect(body.data.simulation.result.targetDistanceMeters).toBe(10);
    expect(body.data.simulation.result.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 10);
    expect(body.data.simulation.result.errorMeters).toBeCloseTo(-7.167540063523475, 10);
    expect(body.data.simulation.toleranceMeters).toBe(0.2);
    expect(body.data.simulation.reason).toMatch(/Undershoot/i);
    expect(body.data.simulation.telemetrySummary.sampleCount).toBeGreaterThan(0);
    expect(body.data.simulation.result.telemetry.length).toBe(
      body.data.simulation.telemetrySummary.sampleCount,
    );
    expect(body.data.simulation.telemetry?.length).toBe(
      body.data.simulation.telemetrySummary.sampleCount,
    );

    await app.close();
  });

  it("POST /simulation/run omits telemetry array when includeTelemetry is false", async () => {
    const compiled = compileDrive10mScript();
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/simulation/run",
      payload: {
        intent: compiled.intent,
        script: compiled.script,
        includeTelemetry: false,
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        simulation: {
          telemetry?: unknown[];
          telemetrySummary: { sampleCount: number };
          result: { telemetry: unknown[] };
        };
      };
    }>();

    expect(body.data.simulation.telemetry).toBeUndefined();
    expect(body.data.simulation.result.telemetry.length).toBeGreaterThan(0);
    expect(body.data.simulation.telemetrySummary.sampleCount).toBeGreaterThan(0);

    await app.close();
  });

  it("POST /simulation/run returns structured validation error for invalid script", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/simulation/run",
      payload: {
        intent: drive10mMissionIntent,
        script: {
          scriptId: "bad_script",
          robotId: "simple_car_v1",
          version: "1.0.0",
          commands: [{ moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 14_000 }],
        },
      },
    });

    expect(response.statusCode).toBe(422);

    const body = response.json<{
      ok: boolean;
      error: {
        code: string;
        phase?: string;
        issues?: { code: string }[];
      };
    }>();

    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.SCRIPT_VALIDATION_FAILED);
    expect(body.error.phase).toBe("validate");
    expect(body.error.issues?.some((issue) => issue.code === "MISSING_RIGHT_MOTOR_COMMAND")).toBe(
      true,
    );

    await app.close();
  });

  it("POST /simulation/run returns 400 for invalid request body", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/simulation/run",
      payload: { intent: drive10mMissionIntent },
    });

    expect(response.statusCode).toBe(400);

    const body = response.json<{ ok: boolean; error: { code: string } }>();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.INVALID_REQUEST);

    await app.close();
  });

  it("GET /simulation/smoke remains available", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "GET",
      url: "/simulation/smoke",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(runSimulationSmoke());

    await app.close();
  });
});
