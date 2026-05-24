import { simpleCarV1RobotDefinition } from "@modubot/domain";
import { parseAndCompileMission } from "@modubot/compiler";
import { validateModuleScript } from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { loadEnv } from "./config/env.js";
import { COMPILER_SMOKE_SOURCE_TEXT, runCompilerSmoke } from "./routes/compiler.js";
import { buildMvpBaselineResponse } from "./routes/domain.js";
import { buildSmokeReferenceModuleScript, runSimulationSmoke } from "./routes/simulation.js";
import { buildServer } from "./server.js";

describe("@modubot/api compiler smoke", () => {
  it("runCompilerSmoke uses parseAndCompileMission from @modubot/compiler", () => {
    const smoke = runCompilerSmoke();

    expect(smoke.diagnostic).toBe(true);
    expect(smoke.sourceText).toBe(COMPILER_SMOKE_SOURCE_TEXT);
    expect(smoke.parseStatus).toBe("success");
    expect(smoke.missionType).toBe("drive_distance");
    expect(smoke.scriptValidation).toBe("ok");
    expect(smoke.prettyScript).toEqual([
      "left_motor.rotate(speed=0.7, durationMs=14000)",
      "right_motor.rotate(speed=0.7, durationMs=14000)",
    ]);

    const compiled = parseAndCompileMission(COMPILER_SMOKE_SOURCE_TEXT, simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    expect(validateModuleScript(compiled.script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
  });

  it("includes diagnostic simulation summary for compiled script", () => {
    const smoke = runCompilerSmoke();

    expect(smoke.simulation?.diagnostic).toBe(true);
    expect(smoke.simulation?.status).toBe("failed");
    expect(smoke.simulation?.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 10);
    expect(smoke.simulation?.reason).toMatch(/Undershoot/i);
  });

  it("GET /compiler/smoke returns diagnostic compiler payload", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "GET",
      url: "/compiler/smoke",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(runCompilerSmoke());

    await app.close();
  });
});

describe("@modubot/api simulation smoke", () => {
  it("buildSmokeReferenceModuleScript uses DSL normalize, parse, and validate", () => {
    const script = buildSmokeReferenceModuleScript();

    expect(script.scriptId).toBe("drive_10m_initial");
    expect(script.robotId).toBe("simple_car_v1");
    expect(script.version).toBe("1.0.0");
    expect(validateModuleScript(script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
  });

  it("invalid DSL script fails validation without a public endpoint", () => {
    const result = validateModuleScript(
      {
        scriptId: "bad",
        robotId: "simple_car_v1",
        version: "1.0.0",
        commands: [{ moduleId: "right_motor", op: "ROTATE", speed: 0.5, durationMs: 1000 }],
      },
      simpleCarV1RobotDefinition,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((issue) => issue.code === "MISSING_LEFT_MOTOR_COMMAND")).toBe(true);
    }
  });

  it("imports @modubot/sim and returns a valid SimulationResult shape", () => {
    const smoke = runSimulationSmoke();

    expect(smoke.diagnostic).toBe(true);
    expect(["success", "failed"]).toContain(smoke.status);
    expect(smoke.status).toBe("failed");
    expect(smoke.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 10);
    expect(smoke.errorMeters).toBe(smoke.actualDistanceMeters - smoke.targetDistanceMeters);
    expect(smoke.telemetrySamples).toBeGreaterThan(0);
    expect(smoke.reason).toMatch(/Undershoot/i);
  });

  it("GET /simulation/smoke returns diagnostic smoke payload", async () => {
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

describe("@modubot/api", () => {
  it("GET /health returns service metadata", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      status: string;
      service: string;
      appName: string;
      mvp: string;
    }>();

    expect(body).toEqual({
      status: "ok",
      service: "modubot-api",
      appName: "ModuBot AI",
      mvp: "Drive 10m Training Lab",
    });

    await app.close();
  });

  it("GET /domain/mvp returns MVP baseline from @modubot/domain", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "GET",
      url: "/domain/mvp",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(buildMvpBaselineResponse());

    await app.close();
  });
});
