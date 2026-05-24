import type { LocalAiActiveSessionEvidence } from "../api/sessionEvidence.js";
import type { LocalAiControllerMetadata } from "../client/types.js";
import {
  buildCheckpointId,
  buildPolicyVersionInfo,
  type LocalAiLearningEvidence,
  type RewardTrend,
  type TrainUpdateStatus,
} from "./evidenceSchemas.js";

export type LocalAiSuggestProbeResult = {
  policyVersionUsed?: number;
  checkpointIdUsed?: string;
  /** Sum of absolute duration deltas in the proposal — optional magnitude metric. */
  changeMagnitude?: number;
};

export type BuildLocalAiLearningEvidenceParams = {
  metadataBefore: LocalAiControllerMetadata;
  metadataAfterFirstTrain: LocalAiControllerMetadata;
  firstSession: LocalAiActiveSessionEvidence;
  secondSession: LocalAiActiveSessionEvidence;
  suggestAfterFirstTrain?: LocalAiSuggestProbeResult;
  baselineSuggestChangeMagnitude?: number;
};

function mapTrainUpdateStatus(session: LocalAiActiveSessionEvidence): TrainUpdateStatus {
  if (session.trainUpdateStatus === "failed") {
    return "skipped";
  }

  return session.trainUpdateStatus;
}

function inferNextSuggestUsesUpdatedPolicy(params: {
  firstSession: LocalAiActiveSessionEvidence;
  secondSession: LocalAiActiveSessionEvidence;
  metadataAfterFirstTrain: LocalAiControllerMetadata;
  suggestAfterFirstTrain?: LocalAiSuggestProbeResult;
}): boolean {
  const updateApplied = params.firstSession.learning?.updateApplied ?? false;

  if (!updateApplied) {
    return false;
  }

  const firstAfter = params.firstSession.controller?.policyVersionAfter;
  const secondBefore = params.secondSession.controller?.policyVersionBefore;

  if (firstAfter !== undefined && secondBefore !== undefined) {
    return secondBefore >= firstAfter;
  }

  const probeVersion = params.suggestAfterFirstTrain?.policyVersionUsed;

  if (probeVersion !== undefined) {
    return probeVersion >= params.metadataAfterFirstTrain.policyVersion;
  }

  return false;
}

function buildRewardTrend(firstSession: LocalAiActiveSessionEvidence): RewardTrend | undefined {
  const experienceCount = firstSession.learning?.experienceCount ?? 0;
  const meanReward = firstSession.learning?.rewardMean;

  if (experienceCount === 0) {
    return undefined;
  }

  return {
    sampleCount: experienceCount,
    ...(meanReward !== undefined ? { meanReward, lastReward: meanReward } : {}),
  };
}

/** Aggregate cross-session learning evidence from two consecutive local_ai training runs. */
export function buildLocalAiLearningEvidenceFromSessions(
  params: BuildLocalAiLearningEvidenceParams,
): LocalAiLearningEvidence {
  const policyBefore =
    params.firstSession.controller?.policyVersionBefore ?? params.metadataBefore.policyVersion;
  const policyAfter =
    params.firstSession.controller?.policyVersionAfter ??
    params.metadataAfterFirstTrain.policyVersion;

  const checkpointId =
    params.firstSession.controller?.checkpointIdAfter ??
    params.metadataAfterFirstTrain.checkpointId ??
    buildCheckpointId(policyAfter);

  const experienceCount = params.firstSession.learning?.experienceCount ?? 0;
  const updateApplied = params.firstSession.learning?.updateApplied ?? false;
  const rewardTrend = buildRewardTrend(params.firstSession);

  return {
    ...(params.firstSession.controllerVersion !== undefined
      ? { controllerVersion: params.firstSession.controllerVersion }
      : {}),
    policyVersion: buildPolicyVersionInfo(policyBefore, policyAfter),
    checkpoint: {
      checkpointId,
      saved: updateApplied,
      policyVersion: policyAfter,
      checkpointLoaded:
        params.metadataAfterFirstTrain.policyVersion > params.metadataBefore.policyVersion,
    },
    trainUpdate: {
      trainUpdateApplied: updateApplied,
      experienceCount,
      status: mapTrainUpdateStatus(params.firstSession),
      ...(params.firstSession.learning?.rewardMean !== undefined
        ? { weightsUpdated: updateApplied }
        : {}),
      ...(rewardTrend !== undefined ? { rewardTrend } : {}),
    },
    nextSuggestUsesUpdatedPolicy: inferNextSuggestUsesUpdatedPolicy({
      firstSession: params.firstSession,
      secondSession: params.secondSession,
      metadataAfterFirstTrain: params.metadataAfterFirstTrain,
      ...(params.suggestAfterFirstTrain !== undefined
        ? { suggestAfterFirstTrain: params.suggestAfterFirstTrain }
        : {}),
    }),
    ...(rewardTrend !== undefined ? { rewardTrend } : {}),
  };
}

export type LocalAiLearningEvaluationMetrics = {
  baselineSuggestionChangeMagnitude?: number;
  rewardMean?: number;
  lastLossValue?: number | null;
  updateCount?: number;
  totalExperienceCount?: number;
  firstSessionPolicyVersionAfter?: number;
  secondSessionPolicyVersionBefore?: number;
  checkpointIdAfterFirstSession?: string;
  checkpointIdBeforeSecondSession?: string;
};

export function buildLocalAiLearningEvaluationMetrics(params: {
  metadataAfterFirstTrain: LocalAiControllerMetadata;
  metadataAfterSecondSession: LocalAiControllerMetadata;
  firstSession: LocalAiActiveSessionEvidence;
  secondSession: LocalAiActiveSessionEvidence;
  suggestAfterFirstTrain?: LocalAiSuggestProbeResult;
  baselineSuggestChangeMagnitude?: number;
}): LocalAiLearningEvaluationMetrics {
  return {
    ...(params.baselineSuggestChangeMagnitude !== undefined
      ? { baselineSuggestionChangeMagnitude: params.baselineSuggestChangeMagnitude }
      : {}),
    ...(params.firstSession.learning?.rewardMean !== undefined
      ? { rewardMean: params.firstSession.learning.rewardMean }
      : {}),
    ...(params.firstSession.learning?.lossValue !== undefined
      ? { lastLossValue: params.firstSession.learning.lossValue }
      : {}),
    ...(params.metadataAfterSecondSession.updateCount !== undefined
      ? { updateCount: params.metadataAfterSecondSession.updateCount }
      : {}),
    ...(params.metadataAfterSecondSession.totalExperienceCount !== undefined
      ? { totalExperienceCount: params.metadataAfterSecondSession.totalExperienceCount }
      : {}),
    ...(params.firstSession.controller?.policyVersionAfter !== undefined
      ? { firstSessionPolicyVersionAfter: params.firstSession.controller.policyVersionAfter }
      : {}),
    ...(params.secondSession.controller?.policyVersionBefore !== undefined
      ? { secondSessionPolicyVersionBefore: params.secondSession.controller.policyVersionBefore }
      : {}),
    ...(params.firstSession.controller?.checkpointIdAfter !== undefined
      ? { checkpointIdAfterFirstSession: params.firstSession.controller.checkpointIdAfter }
      : {}),
    ...(params.secondSession.controller?.checkpointIdBefore !== undefined
      ? { checkpointIdBeforeSecondSession: params.secondSession.controller.checkpointIdBefore }
      : {}),
    ...(params.suggestAfterFirstTrain?.changeMagnitude !== undefined
      ? { baselineSuggestionChangeMagnitude: params.suggestAfterFirstTrain.changeMagnitude }
      : {}),
  };
}
