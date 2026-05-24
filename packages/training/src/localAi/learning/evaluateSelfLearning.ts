import type {
  LocalAiLearningEvidence,
  SelfLearningCriterionId,
  SelfLearningCriterionResult,
} from "./evidenceSchemas.js";

export type SelfLearningAcceptanceReport = {
  passed: boolean;
  criteria: SelfLearningCriterionResult[];
};

function criterion(
  criterionId: SelfLearningCriterionId,
  passed: boolean,
  detail?: string,
): SelfLearningCriterionResult {
  return detail === undefined ? { criterionId, passed } : { criterionId, passed, detail };
}

/**
 * Evaluate MVP self-learning acceptance criteria from learning evidence.
 * Pure function — no I/O. Used by tests and future API/UI layers.
 */
export function evaluateSelfLearningAcceptance(
  evidence: LocalAiLearningEvidence,
): SelfLearningAcceptanceReport {
  const rewardTrend = evidence.rewardTrend ?? evidence.trainUpdate.rewardTrend;

  const criteria: SelfLearningCriterionResult[] = [
    criterion(
      "policyVersionChanged",
      evidence.policyVersion.changed,
      `before=${evidence.policyVersion.before}, after=${evidence.policyVersion.after}`,
    ),
    criterion(
      "checkpointSaved",
      evidence.checkpoint?.saved === true,
      evidence.checkpoint?.checkpointId ?? "no checkpoint",
    ),
    criterion(
      "trainUpdateApplied",
      evidence.trainUpdate.trainUpdateApplied &&
        (evidence.trainUpdate.status === "accepted" ||
          evidence.trainUpdate.status === "accepted_stub"),
      `status=${evidence.trainUpdate.status}`,
    ),
    criterion(
      "experienceCountPositive",
      evidence.trainUpdate.experienceCount > 0,
      `count=${evidence.trainUpdate.experienceCount}`,
    ),
    criterion("nextSuggestUsesUpdatedPolicy", evidence.nextSuggestUsesUpdatedPolicy),
    criterion(
      "rewardTrendRecorded",
      rewardTrend !== undefined && rewardTrend.sampleCount > 0,
      rewardTrend ? `samples=${rewardTrend.sampleCount}` : "no reward trend",
    ),
  ];

  return {
    passed: criteria.every((entry) => entry.passed),
    criteria,
  };
}

/** Attach computed criteria results to evidence (immutable). */
export function withSelfLearningCriteria(
  evidence: LocalAiLearningEvidence,
): LocalAiLearningEvidence {
  const report = evaluateSelfLearningAcceptance(evidence);

  return {
    ...evidence,
    criteria: report.criteria,
  };
}
