import { describe, expect, it } from "vitest";

import { buildSelfLearningEvidenceView } from "./local-ai-formatters";
import type { LocalAiCompatibility } from "./training-api";

const heuristicDisabled: LocalAiCompatibility = {
  enabled: false,
  available: false,
  reason: "not_implemented",
};

const localAiApplied: LocalAiCompatibility = {
  enabled: true,
  available: true,
  strategy: "local_ai",
  usedFallback: false,
  controllerVersion: "0.1.0-test",
  trainingSteps: 1,
  policyVersion: 4,
  experiencesSubmitted: 1,
  trainUpdateStatus: "accepted_stub",
  controller: {
    controllerVersion: "0.1.0-test",
    activePolicyHeadId: "motor_duration_v1",
    policyVersionBefore: 3,
    policyVersionAfter: 4,
    checkpointIdBefore: "policy-v3",
    checkpointIdAfter: "policy-v4",
  },
  learning: {
    trainCalled: true,
    updateApplied: true,
    experienceCount: 1,
    rewardMean: 0.42,
    lossValue: 0.015,
  },
};

const localAiSkipped: LocalAiCompatibility = {
  enabled: true,
  available: true,
  strategy: "local_ai",
  usedFallback: false,
  trainingSteps: 0,
  policyVersion: 3,
  experiencesSubmitted: 1,
  trainUpdateStatus: "failed",
  controller: {
    controllerVersion: "0.1.0-test",
    activePolicyHeadId: "motor_duration_v1",
    policyVersionBefore: 3,
    policyVersionAfter: 3,
    checkpointIdBefore: "policy-v3",
    checkpointIdAfter: "policy-v3",
  },
  learning: {
    trainCalled: true,
    updateApplied: false,
    experienceCount: 1,
    skippedReason: "train_request_failed",
  },
};

const fallbackLocalAi: LocalAiCompatibility = {
  enabled: true,
  available: false,
  reason: "unavailable",
  usedFallback: true,
  strategy: "heuristic",
  learning: {
    trainCalled: false,
    updateApplied: false,
    experienceCount: 0,
    skippedReason: "controller_unavailable",
  },
};

describe("buildSelfLearningEvidenceView", () => {
  it("describes heuristic baseline when local AI is disabled", () => {
    const view = buildSelfLearningEvidenceView(heuristicDisabled, "heuristic");

    expect(view.strategyLabel).toBe("Heuristic");
    expect(view.controllerStatusLabel).toBe("Not used");
    expect(view.headline).toContain("Self-learning not used");
    expect(view.showLearningDetails).toBe(false);
    expect(view.policyVersionLabel).toBeNull();
  });

  it("shows policy updated state for local_ai with learning evidence", () => {
    const view = buildSelfLearningEvidenceView(localAiApplied, "local_ai");

    expect(view.strategyLabel).toBe("Local AI");
    expect(view.controllerStatusLabel).toBe("Available");
    expect(view.policyVersionLabel).toBe("v3 → v4");
    expect(view.trainUpdateLabel).toBe("Policy updated");
    expect(view.experienceCount).toBe(1);
    expect(view.rewardMean).toBe(0.42);
    expect(view.lossValue).toBe(0.015);
    expect(view.checkpointId).toBe("policy-v4");
    expect(view.nextSessionHint).toBe("Next local_ai run will use policy v4");
  });

  it("shows skipped reason when train update did not apply", () => {
    const view = buildSelfLearningEvidenceView(localAiSkipped, "local_ai");

    expect(view.trainUpdateLabel).toContain("Learning skipped");
    expect(view.trainUpdateLabel).toContain("controller train request failed");
    expect(view.nextSessionHint).toBe("Next local_ai run will use policy v3");
  });

  it("shows fallback badge copy when controller was unavailable", () => {
    const view = buildSelfLearningEvidenceView(fallbackLocalAi, "local_ai");

    expect(view.isFallback).toBe(true);
    expect(view.strategyLabel).toBe("Heuristic (fallback)");
    expect(view.controllerStatusLabel).toContain("fallback to heuristic");
    expect(view.headline).toContain("Fallback to heuristic");
    expect(view.trainUpdateLabel).toContain("controller unavailable");
  });

  it("remains compatible with EPIC-08 localAi without learning block", () => {
    const legacy: LocalAiCompatibility = {
      enabled: true,
      available: true,
      trainingSteps: 1,
      policyVersion: 1,
      experiencesSubmitted: 1,
      trainUpdateStatus: "accepted_stub",
    };

    const view = buildSelfLearningEvidenceView(legacy, "local_ai");

    expect(view.policyVersionLabel).toBe("v1");
    expect(view.trainUpdateLabel).toBe("Policy updated");
    expect(view.experienceCount).toBe(1);
  });
});
