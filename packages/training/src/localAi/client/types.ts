import type { LocalAiControllerContext } from "../boundary/schemas.js";

/** Minimal controller metadata returned by GET /metadata. */
export type LocalAiControllerMetadata = {
  version: string;
  strategyId: string;
  trainingSteps: number;
  policyVersion: number;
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
  status: "accepted" | "accepted_stub";
  message: string;
  policyHeadId: "motor_duration_v1";
  weightsUpdated: boolean;
  experienceCount: number;
  policyVersion: number;
  trainingSteps: number;
};

/** HTTP boundary for the optional local AI controller service (injected in API tests). */
export type LocalAiControllerClient = {
  isAvailable(): Promise<boolean>;
  suggest(context: LocalAiControllerContext, requestId?: string): Promise<unknown>;
  train(experiences: LocalAiTrainUpdateExperience[]): Promise<LocalAiTrainUpdateResult>;
  getMetadata(): Promise<LocalAiControllerMetadata>;
};
