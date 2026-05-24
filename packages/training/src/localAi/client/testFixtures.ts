import type { LocalAiTrainUpdateResult } from "./types.js";

/** Minimal valid train response for tests and stubs (EPIC-09 Stream B fields). */
export function createMockLocalAiTrainResult(
  overrides: Partial<LocalAiTrainUpdateResult> = {},
): LocalAiTrainUpdateResult {
  return {
    status: "accepted_stub",
    message: "Mock train accepted",
    policyHeadId: "motor_duration_v1",
    weightsUpdated: true,
    experienceCount: 1,
    policyVersion: 1,
    trainingSteps: 1,
    updateApplied: true,
    policyVersionBefore: 0,
    policyVersionAfter: 1,
    checkpointIdBefore: "policy-v0",
    checkpointIdAfter: "policy-v1",
    rewardMean: 0.5,
    ...overrides,
  };
}
