import { afterEach, describe, expect, it } from "vitest";

import { loadEnv } from "../config/env.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";
import { EPIC092_FUNCTIONAL_ANCHOR } from "./epic092FunctionalAnchor.js";
import { createDrive100mUnsafeAiClient } from "./epic092Fixtures.js";
import {
  hasRecoveryEvidence,
  resolveBestActualMeters,
  type TrainingRunSuccessBody,
} from "./epic091Fixtures.js";

const HEURISTIC_PAYLOAD = {
  missionText: EPIC092_FUNCTIONAL_ANCHOR.missionText,
  trainingStrategy: "heuristic" as const,
  fallbackToHeuristic: false,
  maxRuns: EPIC092_FUNCTIONAL_ANCHOR.maxRuns,
};

const LOCAL_AI_FALLBACK_PAYLOAD = {
  missionText: EPIC092_FUNCTIONAL_ANCHOR.missionText,
  trainingStrategy: "local_ai" as const,
  fallbackToHeuristic: true,
  maxRuns: EPIC092_FUNCTIONAL_ANCHOR.maxRuns,
};

describe("EPIC-09.2 — long distance mission segmentation acceptance", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
  });

  it("POST /mission/run compiles and simulates drive 100 meters", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/mission/run",
      payload: { missionText: EPIC092_FUNCTIONAL_ANCHOR.missionText },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      ok: true;
      data: {
        script: { commands: Array<{ durationMs: number }> };
        compileNotes: Array<{ code: string }>;
        prettyScript: string;
        simulation: { result: { actualDistanceMeters: number; durationMs: number } };
      };
    }>();

    expect(body.data.script.commands.length).toBeGreaterThan(2);
    expect(body.data.compileNotes.some((note) => note.code === "DURATION_SEGMENTED")).toBe(true);
    expect(body.data.prettyScript).toContain("movement segments:");
    expect(body.data.simulation.result.durationMs).toBe(140_000);

    for (const command of body.data.script.commands) {
      expect(command.durationMs).toBeLessThanOrEqual(
        EPIC092_FUNCTIONAL_ANCHOR.maxSegmentDurationMs,
      );
    }

    await app.close();
  });

  it("POST /training/run with heuristic reaches 100m target", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: HEURISTIC_PAYLOAD,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TrainingRunSuccessBody>();
    const bestActual = resolveBestActualMeters(body.data);

    expect(body.data.bestRun?.missionStatus).toBe("success");
    expect(bestActual).toBeGreaterThanOrEqual(EPIC092_FUNCTIONAL_ANCHOR.targetActualMinMeters);
    expect(bestActual).toBeLessThanOrEqual(EPIC092_FUNCTIONAL_ANCHOR.targetActualMaxMeters);
    expect(body.data.compileNotes.some((note) => note.code === "DURATION_SEGMENTED")).toBe(true);

    const bestScript = body.data.bestScript ?? body.data.initialScript;
    expect(bestScript.commands.length).toBeGreaterThan(2);

    await app.close();
  });

  it("POST /training/run with local_ai + fallback reaches 100m target", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createDrive100mUnsafeAiClient(),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: LOCAL_AI_FALLBACK_PAYLOAD,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TrainingRunSuccessBody>();
    const bestActual = resolveBestActualMeters(body.data);

    expect(body.data.bestRun?.missionStatus).toBe("success");
    expect(bestActual).toBeGreaterThanOrEqual(EPIC092_FUNCTIONAL_ANCHOR.targetActualMinMeters);
    expect(bestActual).toBeLessThanOrEqual(EPIC092_FUNCTIONAL_ANCHOR.targetActualMaxMeters);
    expect(hasRecoveryEvidence(body.data)).toBe(true);

    await app.close();
  });
});
