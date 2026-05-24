import { afterEach, describe, expect, it } from "vitest";

import { loadEnv } from "../config/env.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";
import { EPIC091_FUNCTIONAL_ANCHOR } from "./epic091FunctionalAnchor.js";
import {
  createDirectSuccessLocalAiClient,
  createRepeatingUnsafeScaleClient,
  hasHonestLocalAiFailureEvidence,
  hasRecoveryEvidence,
  resolveBestActualMeters,
  type TrainingRunSuccessBody,
} from "./epic091Fixtures.js";

const FALLBACK_ACCEPTANCE_PAYLOAD = {
  missionText: EPIC091_FUNCTIONAL_ANCHOR.missionText,
  trainingStrategy: EPIC091_FUNCTIONAL_ANCHOR.trainingStrategy,
  fallbackToHeuristic: true,
  maxRuns: EPIC091_FUNCTIONAL_ANCHOR.maxRuns,
} as const;

const STRICT_LOCAL_AI_PAYLOAD = {
  missionText: EPIC091_FUNCTIONAL_ANCHOR.missionText,
  trainingStrategy: EPIC091_FUNCTIONAL_ANCHOR.trainingStrategy,
  fallbackToHeuristic: false,
  maxRuns: EPIC091_FUNCTIONAL_ANCHOR.maxRuns,
} as const;

describe("EPIC-09.1 Stream E — functional acceptance for local_ai drive 10m", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
  });

  it("reaches target with fallback enabled after unsafe AI scale is recovered", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createRepeatingUnsafeScaleClient(),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: FALLBACK_ACCEPTANCE_PAYLOAD,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TrainingRunSuccessBody>();
    const { data } = body;
    const bestActual = resolveBestActualMeters(data);

    expect(data.bestRun?.missionStatus).toBe("success");
    expect(data.stopReason).toBe("success");
    expect(bestActual).toBeGreaterThanOrEqual(EPIC091_FUNCTIONAL_ANCHOR.targetActualMinMeters);
    expect(bestActual).toBeLessThanOrEqual(EPIC091_FUNCTIONAL_ANCHOR.targetActualMaxMeters);
    expect(hasRecoveryEvidence(data)).toBe(true);
    expect(data.localAi.enabled).toBe(true);
    expect(data.localAi.available).toBe(true);
    expect(data.localAi.learning).toBeDefined();

    await app.close();
  });

  it("local_ai-only succeeds physically when controller proposes a sane scale", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createDirectSuccessLocalAiClient(),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: STRICT_LOCAL_AI_PAYLOAD,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TrainingRunSuccessBody>();
    const { data } = body;
    const bestActual = resolveBestActualMeters(data);

    expect(data.bestRun?.missionStatus).toBe("success");
    expect(data.stopReason).toBe("success");
    expect(bestActual).toBeGreaterThanOrEqual(EPIC091_FUNCTIONAL_ANCHOR.targetActualMinMeters);
    expect(bestActual).toBeLessThanOrEqual(EPIC091_FUNCTIONAL_ANCHOR.targetActualMaxMeters);
    expect(data.improvementSummary.reachedTarget).toBe(true);
    expect(data.localAi.enabled).toBe(true);
    expect(data.localAi.available).toBe(true);
    expect(data.localAi.learning).toBeDefined();

    await app.close();
  });

  it("local_ai-only fails honestly with guard evidence when unsafe scale repeats", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createRepeatingUnsafeScaleClient(),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: STRICT_LOCAL_AI_PAYLOAD,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TrainingRunSuccessBody>();
    const { data } = body;

    expect(data.bestRun?.missionStatus).toBe("failed");
    expect(data.stopReason).not.toBe("success");
    expect(data.improvementSummary.reachedTarget).toBe(false);
    expect(hasHonestLocalAiFailureEvidence(data)).toBe(true);
    expect(data.improvementSummary.improvementHeadline).not.toMatch(/improved by -/);

    if (data.localAi.enabled && data.localAi.available && data.localAi.learning?.updateApplied) {
      expect(data.bestRun?.missionStatus).toBe("failed");
      expect(resolveBestActualMeters(data)).toBeCloseTo(
        EPIC091_FUNCTIONAL_ANCHOR.failedBestActualMeters,
        2,
      );
    }

    await app.close();
  });

  it("regression anchor: strict local_ai without recovery stops at ~7.578 m best instruction", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createRepeatingUnsafeScaleClient(),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: STRICT_LOCAL_AI_PAYLOAD,
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<TrainingRunSuccessBody>();

    expect(resolveBestActualMeters(body.data)).toBeCloseTo(
      EPIC091_FUNCTIONAL_ANCHOR.failedBestActualMeters,
      2,
    );
    expect(body.data.stopReason).toBe("patch_rejected");
    expect(body.data.appliedInstructionPatches).toHaveLength(1);
    expect(body.data.appliedInstructionPatches[0]?.source).toBe("ai_controller");

    await app.close();
  });
});
