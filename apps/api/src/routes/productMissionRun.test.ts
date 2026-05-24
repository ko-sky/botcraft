import { drive10mMissionIntent } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { loadEnv } from "../config/env.js";
import { buildServer } from "../server.js";

describe("@modubot/api product mission run", () => {
  it('POST /mission/run orchestrates parse → compile → simulate for "drive 10 meters"', async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/run",
      payload: { missionText: "drive 10 meters" },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      requestId: string;
      data: {
        sourceText: string;
        intent: typeof drive10mMissionIntent;
        script: { commands: { moduleId: string }[] };
        prettyScript: string;
        compileNotes: unknown[];
        strategy: { id: string };
        pipeline: {
          status: string;
          phases: Record<string, string>;
          missionStatus: string;
        };
        simulation: {
          result: {
            status: string;
            actualDistanceMeters: number;
            targetDistanceMeters: number;
          };
          reason: string | null;
          telemetry?: unknown[];
        };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.sourceText).toBe("drive 10 meters");
    expect(body.data.intent).toEqual(drive10mMissionIntent);
    expect(body.data.script.commands.map((command) => command.moduleId).sort()).toEqual([
      "left_motor",
      "right_motor",
    ]);
    expect(body.data.prettyScript).toContain("left_motor.rotate(");
    expect(body.data.pipeline.status).toBe("completed");
    expect(body.data.pipeline.phases).toEqual({
      parse: "success",
      compile: "success",
      validate: "success",
      simulate: "success",
    });
    expect(body.data.pipeline.missionStatus).toBe("failed");
    expect(body.data.simulation.result.status).toBe("failed");
    expect(body.data.simulation.result.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 10);
    expect(body.data.simulation.reason).toMatch(/Undershoot/i);
    expect(body.data.simulation.telemetry?.length).toBeGreaterThan(0);

    await app.close();
  });

  it("pipeline success with mission failure: ok=true while simulation.result.status=failed", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/run",
      payload: { missionText: "проедь 10 метров" },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      data: {
        pipeline: { status: string; missionStatus: string };
        simulation: { result: { status: string } };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.pipeline.status).toBe("completed");
    expect(body.data.pipeline.missionStatus).toBe("failed");
    expect(body.data.simulation.result.status).toBe("failed");

    await app.close();
  });

  it("POST /mission/run returns parse failure for unsupported mission text", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/run",
      payload: { missionText: "rotate 90 degrees" },
    });

    expect(response.statusCode).toBe(422);

    const body = response.json<{
      ok: boolean;
      error: {
        code: string;
        phase?: string;
        issues?: { code: string }[];
        details?: { sourceText?: string };
      };
    }>();

    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.MISSION_PARSE_FAILED);
    expect(body.error.phase).toBe("parse");
    expect(body.error.issues?.[0]?.code).toBe("UNSUPPORTED_MISSION");
    expect(body.error.details?.sourceText).toBe("rotate 90 degrees");

    await app.close();
  });

  it("POST /mission/run returns 400 for invalid request body", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/run",
      payload: { missionText: "" },
    });

    expect(response.statusCode).toBe(400);

    const body = response.json<{ ok: boolean; error: { code: string } }>();
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.INVALID_REQUEST);

    await app.close();
  });

  it("lower-level product routes remain available alongside consolidated endpoint", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const parseResponse = await app.inject({
      method: "POST",
      url: "/mission/parse",
      payload: { missionText: "drive 10 meters" },
    });

    expect(parseResponse.statusCode).toBe(200);
    expect(parseResponse.json<{ ok: boolean }>().ok).toBe(true);

    await app.close();
  });
});
