import type { LocalAiControllerContext } from "../boundary/schemas.js";

/** Controller metadata returned by GET /metadata. */
export type LocalAiControllerMetadata = {
  version: string;
  strategyId: string;
  trainingSteps: number;
  policyVersion: number;
  checkpointId?: string;
  activePolicyHeadId?: "motor_duration_v1";
  updateCount?: number;
  totalExperienceCount?: number;
  lastRewardMean?: number;
  lastLossValue?: number;
  checkpointLoaded?: boolean;
};

/** One experience row for POST /train. */
export type LocalAiTrainUpdateExperience = {
  sessionId: string;
  runId: string;
  reward: number;
  policyHeadId: "motor_duration_v1";
  featureVector?: number[];
  heuristicScaleHint?: number;
  proposedScale?: number;
};

export type LocalAiTrainUpdateResult = {
  status: "accepted" | "accepted_stub" | "skipped";
  message: string;
  policyHeadId: "motor_duration_v1";
  weightsUpdated: boolean;
  experienceCount: number;
  policyVersion: number;
  trainingSteps: number;
  updateApplied: boolean;
  policyVersionBefore: number;
  policyVersionAfter: number;
  checkpointIdBefore: string;
  checkpointIdAfter: string;
  rewardMean: number;
  lossValue?: number | null;
  skippedReason?: string | null;
};

/** Dev-only policy reset summary from POST /learning/reset. */
export type LocalAiLearningResetResult = {
  status: "reset";
  message: string;
  policyVersion: number;
  checkpointId: string;
  updateCount: number;
  trainingSteps: number;
  totalExperienceCount: number;
  checkpointArchived: boolean;
  archivePath?: string | null;
  experienceLogPreserved: boolean;
  experienceLogEntryCount: number;
};

/** HTTP boundary for the optional local AI controller service (injected in API tests). */
export type LocalAiControllerClient = {
  isAvailable(): Promise<boolean>;
  suggest(
    context: LocalAiControllerContext,
    requestId?: string,
    options?: { inferenceOnly?: boolean },
  ): Promise<unknown>;
  train(experiences: LocalAiTrainUpdateExperience[]): Promise<LocalAiTrainUpdateResult>;
  getMetadata(): Promise<LocalAiControllerMetadata>;
  resetLearning(): Promise<LocalAiLearningResetResult>;
};
