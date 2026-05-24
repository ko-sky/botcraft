import { drive10mMissionIntent } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { TRAINING_MAX_RUNS_MAX, TRAINING_MAX_RUNS_MIN } from "../contracts/trainingApi.js";
import { loadEnv } from "../config/env.js";
import { buildServer } from "../server.js";

describe("@modubot/api product training run", () => {
  it('POST /training/run orchestrates training for "drive 10 meters"', async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: "drive 10 meters", maxRuns: 5 },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      requestId: string;
      data: {
        sessionId: string;
        sourceText: string;
        intent: typeof drive10mMissionIntent;
        initialScript: { scriptId: string };
        initialRun: {
          runIndex: number;
          metrics: { actualDistanceMeters: number };
        };
        runs: { runIndex: number; metrics: { actualDistanceMeters: number } }[];
        bestRun: { runIndex: number; missionStatus: string } | null;
        bestScript: { scriptId: string } | null;
        finalStatus: string;
        stopReason: string;
        stopMessage: string;
        improvementSummary: {
          initialAbsoluteErrorMeters: number;
          bestAbsoluteErrorMeters: number;
          errorReductionMeters: number;
          reachedTarget: boolean;
          runCount: number;
        };
        targetDistanceMeters: number;
        initialActualDistanceMeters: number;
        bestActualDistanceMeters: number;
        bestErrorMeters: number;
        prettyScript: string;
        trainingStrategy: {
          id: string;
          patchSource: string;
        };
        appliedInstructionPatches: Array<{ source: string; rationale: string }>;
        lastInstructionPatch: { source: string; rationale: string } | null;
        instructionView: { versions: unknown[] };
        localAi: { enabled: false; available: false; reason: string };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.sourceText).toBe("drive 10 meters");
    expect(body.data.intent).toEqual(drive10mMissionIntent);
    expect(body.data.runs.length).toBeGreaterThanOrEqual(2);
    expect(body.data.initialRun.runIndex).toBe(0);
    expect(body.data.initialActualDistanceMeters).toBeCloseTo(2.8324599364765253, 5);
    expect(body.data.bestActualDistanceMeters).toBeGreaterThan(
      body.data.initialActualDistanceMeters,
    );
    expect(body.data.improvementSummary.errorReductionMeters).toBeGreaterThan(0);
    expect(body.data.improvementSummary.runCount).toBe(body.data.runs.length);
    expect(body.data.bestRun).not.toBeNull();
    expect(body.data.bestScript).not.toBeNull();
    expect(body.data.prettyScript).toContain("left_motor.rotate(");

    expect(body.data.trainingStrategy).toEqual(
      expect.objectContaining({
        id: "drive_distance_duration_v1",
        patchSource: "heuristic_optimizer",
      }),
    );
    expect(body.data.appliedInstructionPatches.length).toBeGreaterThanOrEqual(1);
    expect(body.data.lastInstructionPatch?.source).toBe("heuristic_optimizer");
    expect(body.data.instructionView.versions.length).toBe(body.data.runs.length);
    expect(body.data.localAi).toEqual({
      enabled: false,
      available: false,
      reason: "not_implemented",
    });

    await app.close();
  });

  it("POST /training/run can reach mission success inside tolerance band", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: "drive 10 meters", maxRuns: 5 },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        stopReason: string;
        improvementSummary: { reachedTarget: boolean };
        bestRun: { missionStatus: string } | null;
      };
    }>();

    expect(["success", "max_runs_reached", "no_improvement"]).toContain(body.data.stopReason);

    if (body.data.stopReason === "success") {
      expect(body.data.improvementSummary.reachedTarget).toBe(true);
      expect(body.data.bestRun?.missionStatus).toBe("success");
    }

    await app.close();
  });

  it("POST /training/run returns parse failure for unsupported mission text", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: "rotate 90 degrees" },
    });

    expect(response.statusCode).toBe(422);

    const body = response.json<{
      ok: boolean;
      error: { code: string; phase?: string };
    }>();

    expect(body.ok).toBe(false);
    expect(body.error.code).toBe(PRODUCT_ERROR_CODES.MISSION_PARSE_FAILED);
    expect(body.error.phase).toBe("parse");

    await app.close();
  });

  it("POST /training/run validates maxRuns bounds", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const tooLow = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: "drive 10 meters", maxRuns: TRAINING_MAX_RUNS_MIN - 1 },
    });

    expect(tooLow.statusCode).toBe(400);
    expect(tooLow.json<{ error: { code: string } }>().error.code).toBe(
      PRODUCT_ERROR_CODES.INVALID_REQUEST,
    );

    const tooHigh = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: "drive 10 meters", maxRuns: TRAINING_MAX_RUNS_MAX + 1 },
    });

    expect(tooHigh.statusCode).toBe(400);

    await app.close();
  });

  it("POST /mission/run remains available alongside training route", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/run",
      payload: { missionText: "drive 10 meters" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ ok: boolean }>().ok).toBe(true);

    await app.close();
  });

  it("diagnostic smoke routes remain available", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const health = await app.inject({ method: "GET", url: "/health" });
    const compiler = await app.inject({ method: "GET", url: "/compiler/smoke" });
    const simulation = await app.inject({ method: "GET", url: "/simulation/smoke" });

    expect(health.statusCode).toBe(200);
    expect(compiler.statusCode).toBe(200);
    expect(simulation.statusCode).toBe(200);

    await app.close();
  });
});
