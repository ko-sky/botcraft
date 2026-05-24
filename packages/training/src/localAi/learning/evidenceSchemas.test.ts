import { describe, expect, it } from "vitest";

import {
  buildCheckpointId,
  buildPolicyVersionInfo,
  controllerCheckpointInfoSchema,
  localAiLearningEvidenceSchema,
  parseLocalAiLearningEvidence,
  policyVersionInfoSchema,
  rewardTrendSchema,
  trainUpdateSummarySchema,
} from "./evidenceSchemas.js";
import {
  evaluateSelfLearningAcceptance,
  withSelfLearningCriteria,
} from "./evaluateSelfLearning.js";

describe("EPIC-09 Stream A — learning evidence schemas", () => {
  it("parses PolicyVersionInfo with consistent changed flag", () => {
    expect(buildPolicyVersionInfo(0, 1)).toEqual({
      before: 0,
      after: 1,
      changed: true,
    });

    expect(buildPolicyVersionInfo(2, 2)).toEqual({
      before: 2,
      after: 2,
      changed: false,
    });

    expect(() => policyVersionInfoSchema.parse({ before: 1, after: 2, changed: false })).toThrow();
  });

  it("parses ControllerCheckpointInfo", () => {
    const checkpoint = controllerCheckpointInfoSchema.parse({
      checkpointId: buildCheckpointId(3),
      saved: true,
      policyVersion: 3,
      checkpointLoaded: true,
    });

    expect(checkpoint.checkpointId).toBe("policy-v3");
  });

  it("parses TrainUpdateSummary with reward trend", () => {
    const summary = trainUpdateSummarySchema.parse({
      trainUpdateApplied: true,
      experienceCount: 2,
      status: "accepted",
      weightsUpdated: true,
      rewardTrend: rewardTrendSchema.parse({
        sampleCount: 2,
        firstReward: -1.2,
        lastReward: 0.4,
        meanReward: -0.4,
        improved: true,
      }),
    });

    expect(summary.experienceCount).toBe(2);
  });

  it("parses full LocalAiLearningEvidence fixture", () => {
    const evidence = parseLocalAiLearningEvidence({
      sessionId: "sess-epic09-a",
      controllerVersion: "0.1.0",
      policyVersion: buildPolicyVersionInfo(0, 1),
      checkpoint: {
        checkpointId: buildCheckpointId(1),
        saved: true,
        policyVersion: 1,
        checkpointLoaded: true,
      },
      trainUpdate: {
        trainUpdateApplied: true,
        experienceCount: 2,
        status: "accepted",
        weightsUpdated: true,
      },
      nextSuggestUsesUpdatedPolicy: true,
      rewardTrend: {
        sampleCount: 2,
        firstReward: -0.8,
        lastReward: 0.2,
        improved: true,
      },
    });

    expect(() => localAiLearningEvidenceSchema.parse(evidence)).not.toThrow();
  });

  it("evaluates self-learning acceptance when all criteria pass", () => {
    const evidence = withSelfLearningCriteria(
      parseLocalAiLearningEvidence({
        policyVersion: buildPolicyVersionInfo(1, 2),
        checkpoint: {
          checkpointId: buildCheckpointId(2),
          saved: true,
          policyVersion: 2,
        },
        trainUpdate: {
          trainUpdateApplied: true,
          experienceCount: 2,
          status: "accepted",
        },
        nextSuggestUsesUpdatedPolicy: true,
        rewardTrend: { sampleCount: 2, lastReward: 0.5 },
      }),
    );

    const report = evaluateSelfLearningAcceptance(evidence);

    expect(report.passed).toBe(true);
    expect(report.criteria.every((entry) => entry.passed)).toBe(true);
    expect(evidence.criteria?.length).toBe(6);
  });

  it("fails acceptance when policy version unchanged after train", () => {
    const report = evaluateSelfLearningAcceptance(
      parseLocalAiLearningEvidence({
        policyVersion: buildPolicyVersionInfo(2, 2),
        checkpoint: {
          checkpointId: buildCheckpointId(2),
          saved: true,
          policyVersion: 2,
        },
        trainUpdate: {
          trainUpdateApplied: false,
          experienceCount: 0,
          status: "skipped",
        },
        nextSuggestUsesUpdatedPolicy: false,
      }),
    );

    expect(report.passed).toBe(false);
    expect(report.criteria.find((c) => c.criterionId === "policyVersionChanged")?.passed).toBe(
      false,
    );
    expect(report.criteria.find((c) => c.criterionId === "trainUpdateApplied")?.passed).toBe(false);
  });
});
