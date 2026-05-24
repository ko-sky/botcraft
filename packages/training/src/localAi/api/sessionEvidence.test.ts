import { describe, expect, it } from "vitest";

import {
  buildLocalAiActiveSessionEvidence,
  buildLocalAiFallbackSessionEvidence,
} from "./sessionEvidence.js";
import { createMockLocalAiTrainResult } from "../client/testFixtures.js";

describe("localAi session evidence builders", () => {
  it("builds active evidence with controller and learning blocks", () => {
    const evidence = buildLocalAiActiveSessionEvidence({
      controllerVersion: "0.2.0",
      activePolicyHeadId: "motor_duration_v1",
      policyVersionBefore: 3,
      checkpointIdBefore: "policy-v3",
      experiencesSubmitted: 2,
      trainCalled: true,
      trainResult: createMockLocalAiTrainResult({
        experienceCount: 2,
        policyVersionBefore: 3,
        policyVersionAfter: 4,
        checkpointIdBefore: "policy-v3",
        checkpointIdAfter: "policy-v4",
        updateApplied: true,
      }),
    });

    expect(evidence.strategy).toBe("local_ai");
    expect(evidence.usedFallback).toBe(false);
    expect(evidence.controller).toMatchObject({
      policyVersionBefore: 3,
      policyVersionAfter: 4,
      checkpointIdBefore: "policy-v3",
      checkpointIdAfter: "policy-v4",
    });
    expect(evidence.learning).toMatchObject({
      trainCalled: true,
      updateApplied: true,
      experienceCount: 2,
    });
  });

  it("marks train failure without changing policy version after", () => {
    const evidence = buildLocalAiActiveSessionEvidence({
      controllerVersion: "0.2.0",
      activePolicyHeadId: "motor_duration_v1",
      policyVersionBefore: 5,
      checkpointIdBefore: "policy-v5",
      experiencesSubmitted: 1,
      trainCalled: true,
      trainFailed: true,
    });

    expect(evidence.trainUpdateStatus).toBe("failed");
    expect(evidence.learning?.updateApplied).toBe(false);
    expect(evidence.learning?.skippedReason).toBe("train_request_failed");
    expect(evidence.controller?.policyVersionAfter).toBe(5);
  });

  it("builds fallback evidence without train call", () => {
    const evidence = buildLocalAiFallbackSessionEvidence();

    expect(evidence).toMatchObject({
      usedFallback: true,
      strategy: "heuristic",
      learning: {
        trainCalled: false,
        updateApplied: false,
        experienceCount: 0,
        skippedReason: "controller_unavailable",
      },
    });
  });
});
