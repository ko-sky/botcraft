import { describe, expect, it } from "vitest";

import type { LocalAiActiveSessionEvidence } from "../api/sessionEvidence.js";
import { buildLocalAiActiveSessionEvidence } from "../api/sessionEvidence.js";
import { createMockLocalAiTrainResult } from "../client/testFixtures.js";
import { createStatefulLocalAiControllerClient } from "../client/statefulMock.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../constants.js";
import { buildLocalAiLearningEvidenceFromSessions } from "./buildLearningEvidenceFromSessions.js";
import { runLocalAiLearningEvaluation } from "./runLocalAiLearningEvaluation.js";

function buildActiveSessionEvidence(
  trainResult: ReturnType<typeof createMockLocalAiTrainResult>,
): LocalAiActiveSessionEvidence {
  return buildLocalAiActiveSessionEvidence({
    controllerVersion: "0.1.0-test",
    activePolicyHeadId: "motor_duration_v1",
    policyVersionBefore: trainResult.policyVersionBefore,
    checkpointIdBefore: trainResult.checkpointIdBefore,
    experiencesSubmitted: trainResult.experienceCount,
    trainResult,
    trainCalled: true,
  });
}

describe("buildLocalAiLearningEvidenceFromSessions", () => {
  it("links session 2 policyVersionBefore to session 1 policyVersionAfter", () => {
    const first = buildActiveSessionEvidence(
      createMockLocalAiTrainResult({
        policyVersionBefore: 0,
        policyVersionAfter: 1,
        checkpointIdBefore: "policy-v0",
        checkpointIdAfter: "policy-v1",
        experienceCount: 1,
        rewardMean: 0.3,
      }),
    );

    const second = buildActiveSessionEvidence(
      createMockLocalAiTrainResult({
        policyVersionBefore: 1,
        policyVersionAfter: 2,
        checkpointIdBefore: "policy-v1",
        checkpointIdAfter: "policy-v2",
        experienceCount: 1,
      }),
    );

    const evidence = buildLocalAiLearningEvidenceFromSessions({
      metadataBefore: {
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 0,
        policyVersion: 0,
      },
      metadataAfterFirstTrain: {
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 1,
        policyVersion: 1,
        checkpointId: "policy-v1",
        updateCount: 1,
        totalExperienceCount: 1,
      },
      firstSession: first,
      secondSession: second,
    });

    expect(evidence.policyVersion).toEqual({ before: 0, after: 1, changed: true });
    expect(evidence.nextSuggestUsesUpdatedPolicy).toBe(true);
    expect(evidence.checkpoint?.checkpointId).toBe("policy-v1");
  });
});

describe("runLocalAiLearningEvaluation", () => {
  it("advances policy across two sessions with stateful mock client", async () => {
    const client = createStatefulLocalAiControllerClient();

    const runTrainingSession = async (): Promise<LocalAiActiveSessionEvidence> => {
      const metadataBefore = await client.getMetadata();
      const trainResult = await client.train([
        {
          sessionId: "sess-eval",
          runId: "run-0",
          reward: 0.25,
          policyHeadId: "motor_duration_v1",
          heuristicScaleHint: 3.531,
        },
      ]);

      return buildLocalAiActiveSessionEvidence({
        controllerVersion: metadataBefore.version,
        activePolicyHeadId: "motor_duration_v1",
        policyVersionBefore: metadataBefore.policyVersion,
        checkpointIdBefore: metadataBefore.checkpointId ?? "policy-v0",
        experiencesSubmitted: 1,
        trainResult,
        trainCalled: true,
      });
    };

    const result = await runLocalAiLearningEvaluation({
      client,
      runTrainingSession,
    });

    expect(result.metadataBefore.policyVersion).toBe(0);
    expect(result.metadataAfterFirstTrain.policyVersion).toBe(1);
    expect(result.metadataAfterSecondSession.policyVersion).toBe(2);
    expect(result.metrics.firstSessionPolicyVersionAfter).toBe(1);
    expect(result.metrics.secondSessionPolicyVersionBefore).toBe(1);
    expect(result.metrics.checkpointIdAfterFirstSession).toBe("policy-v1");
    expect(result.metrics.checkpointIdBeforeSecondSession).toBe("policy-v1");
    expect(result.metrics.updateCount).toBe(2);
    expect(result.metrics.totalExperienceCount).toBe(2);
    expect(result.metrics.rewardMean).toBeDefined();
    expect(result.report.passed).toBe(true);
  });

  it("reset isolates policy store for a fresh evaluation", async () => {
    const client = createStatefulLocalAiControllerClient();

    await client.train([
      {
        sessionId: "warmup",
        runId: "run-0",
        reward: 1,
        policyHeadId: "motor_duration_v1",
      },
    ]);

    client.reset();

    expect((await client.getMetadata()).policyVersion).toBe(0);

    const result = await runLocalAiLearningEvaluation({
      client,
      runTrainingSession: async () => {
        const metadataBefore = await client.getMetadata();
        const trainResult = await client.train([
          {
            sessionId: "sess",
            runId: "run-0",
            reward: 0.5,
            policyHeadId: "motor_duration_v1",
          },
        ]);

        return buildLocalAiActiveSessionEvidence({
          controllerVersion: metadataBefore.version,
          activePolicyHeadId: "motor_duration_v1",
          policyVersionBefore: metadataBefore.policyVersion,
          checkpointIdBefore: metadataBefore.checkpointId ?? "policy-v0",
          experiencesSubmitted: 1,
          trainResult,
          trainCalled: true,
        });
      },
    });

    expect(result.metadataAfterFirstTrain.policyVersion).toBe(1);
    expect(result.metadataAfterSecondSession.policyVersion).toBe(2);
  });
});
