import {
  createStatefulLocalAiControllerClient,
  runLocalAiLearningEvaluation,
  type LocalAiActiveSessionEvidence,
} from "@modubot/training";
import { afterEach, describe, expect, it } from "vitest";

import { loadEnv } from "../config/env.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";

const MISSION_PAYLOAD = {
  missionText: "drive 10 meters",
  maxRuns: 5,
  trainingStrategy: "local_ai" as const,
};

function extractLocalAiEvidence(body: unknown): LocalAiActiveSessionEvidence {
  const parsed = body as {
    ok: boolean;
    data: { localAi: LocalAiActiveSessionEvidence };
  };

  if (
    !parsed.ok ||
    parsed.data.localAi.enabled !== true ||
    parsed.data.localAi.available !== true
  ) {
    throw new Error("Expected active local_ai session evidence");
  }

  return parsed.data.localAi;
}

describe("EPIC-09 Stream E — multi-session self-learning evaluation", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
  });

  it("second local_ai session starts from previous policyVersion and checkpoint", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createStatefulLocalAiControllerClient();

    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => client,
    });

    const app = await buildServer(env);

    const result = await runLocalAiLearningEvaluation({
      client,
      runTrainingSession: async () => {
        const response = await app.inject({
          method: "POST",
          url: "/training/run",
          payload: MISSION_PAYLOAD,
        });

        expect(response.statusCode).toBe(200);
        return extractLocalAiEvidence(response.json());
      },
    });

    expect(result.firstSession.learning?.updateApplied).toBe(true);
    expect(result.firstSession.controller?.policyVersionAfter).toBeGreaterThan(
      result.firstSession.controller?.policyVersionBefore ?? -1,
    );
    expect(result.secondSession.controller?.policyVersionBefore).toBe(
      result.firstSession.controller?.policyVersionAfter,
    );
    expect(result.metrics.checkpointIdBeforeSecondSession).toBe(
      result.metrics.checkpointIdAfterFirstSession,
    );
    expect(result.metrics.updateCount).toBeGreaterThanOrEqual(2);
    expect(result.metrics.totalExperienceCount).toBeGreaterThanOrEqual(2);
    expect(result.evidence.nextSuggestUsesUpdatedPolicy).toBe(true);
    expect(result.report.passed).toBe(true);

    await app.close();
  });

  it("reports bounded metrics without requiring heuristic improvement", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createStatefulLocalAiControllerClient();

    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => client,
    });

    const app = await buildServer(env);

    const result = await runLocalAiLearningEvaluation({
      client,
      runTrainingSession: async () => {
        const response = await app.inject({
          method: "POST",
          url: "/training/run",
          payload: MISSION_PAYLOAD,
        });

        expect(response.statusCode).toBe(200);
        return extractLocalAiEvidence(response.json());
      },
    });

    expect(result.metrics.rewardMean).toBeDefined();
    expect(Number.isFinite(result.metrics.rewardMean)).toBe(true);
    expect(result.metrics.firstSessionPolicyVersionAfter).toBeDefined();
    expect(result.metrics.secondSessionPolicyVersionBefore).toBeDefined();

    await app.close();
  });
});
