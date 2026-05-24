import { describe, expect, it } from "vitest";

import { loadEnv } from "../config/env.js";
import { buildServer } from "../server.js";
import { EPIC07_REGRESSION_ANCHOR } from "./epic07Anchor.js";

describe("EPIC-07 regression anchor (EPIC-07.5 Stream G)", () => {
  it('POST /mission/run preserves baseline undershoot for "drive 10 meters"', async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/run",
      payload: { missionText: EPIC07_REGRESSION_ANCHOR.missionText },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      data: {
        pipeline: { missionStatus: string };
        simulation: { result: { actualDistanceMeters: number; status: string } };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.pipeline.missionStatus).toBe("failed");
    expect(body.data.simulation.result.status).toBe("failed");
    expect(body.data.simulation.result.actualDistanceMeters).toBeCloseTo(
      EPIC07_REGRESSION_ANCHOR.baselineActualDistanceMeters,
      10,
    );

    await app.close();
  });

  it("POST /training/run preserves heuristic 2-run success anchor after migration prep", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: EPIC07_REGRESSION_ANCHOR.missionText, maxRuns: 5 },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      data: {
        stopReason: string;
        initialActualDistanceMeters: number;
        bestActualDistanceMeters: number;
        improvementSummary: { runCount: number; reachedTarget: boolean };
        bestScript: { commands: Array<{ durationMs: number }> } | null;
        trainingStrategy: { id: string; patchSource: string };
        appliedInstructionPatches: unknown[];
        localAi: { enabled: false; available: false; reason: string };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.stopReason).toBe(EPIC07_REGRESSION_ANCHOR.expectedStopReason);
    expect(body.data.improvementSummary.runCount).toBe(EPIC07_REGRESSION_ANCHOR.expectedRunCount);
    expect(body.data.improvementSummary.reachedTarget).toBe(true);
    expect(body.data.initialActualDistanceMeters).toBeCloseTo(
      EPIC07_REGRESSION_ANCHOR.baselineActualDistanceMeters,
      10,
    );
    expect(body.data.bestActualDistanceMeters).toBeCloseTo(
      EPIC07_REGRESSION_ANCHOR.bestActualDistanceMeters,
      8,
    );
    expect(body.data.bestScript?.commands[0]?.durationMs).toBe(
      EPIC07_REGRESSION_ANCHOR.patchedDurationMs,
    );
    expect(body.data.bestScript?.commands[1]?.durationMs).toBe(
      EPIC07_REGRESSION_ANCHOR.patchedDurationMs,
    );
    expect(body.data.trainingStrategy.id).toBe(EPIC07_REGRESSION_ANCHOR.trainingStrategyId);
    expect(body.data.trainingStrategy.patchSource).toBe(EPIC07_REGRESSION_ANCHOR.patchSource);
    expect(body.data.appliedInstructionPatches.length).toBe(1);
    expect(body.data.localAi).toEqual(EPIC07_REGRESSION_ANCHOR.localAi);

    await app.close();
  });

  it("diagnostic smoke routes remain healthy after migration prep", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const health = await app.inject({ method: "GET", url: "/health" });
    const domain = await app.inject({ method: "GET", url: "/domain/mvp" });
    const compiler = await app.inject({ method: "GET", url: "/compiler/smoke" });
    const simulation = await app.inject({ method: "GET", url: "/simulation/smoke" });

    expect(health.statusCode).toBe(200);
    expect(health.json<{ status: string }>().status).toBe("ok");
    expect(domain.statusCode).toBe(200);
    expect(domain.body).toContain("simple_car_v1");
    expect(compiler.statusCode).toBe(200);
    expect(simulation.statusCode).toBe(200);
    expect(simulation.body).toContain("2.832");

    await app.close();
  });
});
