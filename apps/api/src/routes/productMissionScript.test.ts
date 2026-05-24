import { drive10mMissionIntent } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { loadEnv } from "../config/env.js";
import { runCompilerSmoke } from "./compiler.js";
import { runSimulationSmoke } from "./simulation.js";
import { buildServer } from "../server.js";

describe("@modubot/api product mission parse", () => {
  it('POST /mission/parse accepts "drive 10 meters"', async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/parse",
      payload: { missionText: "drive 10 meters" },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      requestId: string;
      data: {
        sourceText: string;
        intent: typeof drive10mMissionIntent;
        robotId: string;
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.requestId.length).toBeGreaterThan(0);
    expect(body.data.sourceText).toBe("drive 10 meters");
    expect(body.data.intent).toEqual(drive10mMissionIntent);
    expect(body.data.robotId).toBe("simple_car_v1");

    await app.close();
  });

  it('POST /mission/parse accepts "проедь 10 метров"', async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/parse",
      payload: { missionText: "проедь 10 метров" },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{ ok: boolean; data: { intent: typeof drive10mMissionIntent } }>();
    expect(body.ok).toBe(true);
    expect(body.data.intent).toEqual(drive10mMissionIntent);

    await app.close();
  });

  it("POST /mission/parse returns structured parse failure for unsupported text", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/parse",
      payload: { missionText: "rotate 90 degrees" },
    });

    expect(response.statusCode).toBe(422);

    const body = response.json<{
      ok: boolean;
      error: { code: string; phase?: string; issues?: { code: string }[] };
    }>();

    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.MISSION_PARSE_FAILED);
    expect(body.error.phase).toBe("parse");
    expect(body.error.issues?.[0]?.code).toBe("UNSUPPORTED_MISSION");

    await app.close();
  });

  it("POST /mission/parse returns 400 for invalid request body", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/parse",
      payload: { missionText: "" },
    });

    expect(response.statusCode).toBe(400);

    const body = response.json<{ ok: boolean; error: { code: string } }>();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.INVALID_REQUEST);

    await app.close();
  });
});

describe("@modubot/api product script compile", () => {
  it("POST /script/compile returns validated ModuleScript for drive_distance intent", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/script/compile",
      payload: { intent: drive10mMissionIntent },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      data: {
        script: {
          scriptId: string;
          robotId: string;
          commands: { moduleId: string; op: string; speed: number; durationMs: number }[];
        };
        prettyScript: string;
        validationResult: { ok: boolean };
        notes: { code: string; message: string }[];
        strategy: { id: string; description: string };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.validationResult).toEqual({ ok: true });
    expect(body.data.script.commands).toHaveLength(2);
    expect(body.data.script.commands.map((command) => command.moduleId).sort()).toEqual([
      "left_motor",
      "right_motor",
    ]);
    expect(body.data.prettyScript).toContain("left_motor.rotate(");
    expect(body.data.prettyScript).toContain("right_motor.rotate(");
    expect(body.data.strategy.id.length).toBeGreaterThan(0);
    expect(body.data.notes.length).toBeGreaterThan(0);

    await app.close();
  });

  it("POST /script/compile returns 400 for invalid intent payload", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/script/compile",
      payload: { intent: { type: "drive_distance" } },
    });

    expect(response.statusCode).toBe(400);

    const body = response.json<{ ok: boolean; error: { code: string } }>();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.INVALID_REQUEST);

    await app.close();
  });
});

describe("@modubot/api diagnostic smoke routes unchanged", () => {
  it("GET /compiler/smoke still returns diagnostic compiler payload", async () => {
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

  it("GET /simulation/smoke still returns diagnostic simulation payload", async () => {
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
