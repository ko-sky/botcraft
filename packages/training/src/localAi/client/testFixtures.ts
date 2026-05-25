import type { LocalAiLearningResetResult, LocalAiTrainUpdateResult } from "./types.js";
import { buildCheckpointId } from "../learning/evidenceSchemas.js";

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

/** Minimal valid learning reset response for tests and stubs. */
export function createMockLocalAiResetResult(
  overrides: Partial<LocalAiLearningResetResult> = {},
): LocalAiLearningResetResult {
  return {
    status: "reset",
    message: "Policy reset to baseline (was v3, now v0).",
    policyVersion: 0,
    checkpointId: buildCheckpointId(0),
    updateCount: 0,
    trainingSteps: 0,
    totalExperienceCount: 0,
    checkpointArchived: true,
    archivePath: "/data/policy/archives/policy-v3.pt",
    experienceLogPreserved: true,
    experienceLogEntryCount: 0,
    ...overrides,
  };
}
