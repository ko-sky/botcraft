import { z } from "zod";

/** Identifiers for MVP self-learning acceptance criteria (EPIC-09 Stream A). */
export const SELF_LEARNING_CRITERION_IDS = [
  "policyVersionChanged",
  "checkpointSaved",
  "trainUpdateApplied",
  "experienceCountPositive",
  "nextSuggestUsesUpdatedPolicy",
  "rewardTrendRecorded",
] as const;

export const selfLearningCriterionIdSchema = z.enum(SELF_LEARNING_CRITERION_IDS);

export type SelfLearningCriterionId = z.infer<typeof selfLearningCriterionIdSchema>;

export const selfLearningCriterionResultSchema = z.object({
  criterionId: selfLearningCriterionIdSchema,
  passed: z.boolean(),
  detail: z.string().optional(),
});

export type SelfLearningCriterionResult = z.infer<typeof selfLearningCriterionResultSchema>;

/** Policy version before/after a train update. */
export const policyVersionInfoSchema = z
  .object({
    before: z.number().int().nonnegative(),
    after: z.number().int().nonnegative(),
    changed: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.changed !== value.after > value.before) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "changed must equal (after > before)",
        path: ["changed"],
      });
    }
  });

export type PolicyVersionInfo = z.infer<typeof policyVersionInfoSchema>;

/** Persisted controller checkpoint metadata. */
export const controllerCheckpointInfoSchema = z.object({
  checkpointId: z.string().min(1),
  saved: z.boolean(),
  policyVersion: z.number().int().nonnegative(),
  checkpointLoaded: z.boolean().optional(),
});

export type ControllerCheckpointInfo = z.infer<typeof controllerCheckpointInfoSchema>;

/** Reward signal summary from submitted experiences. */
export const rewardTrendSchema = z.object({
  sampleCount: z.number().int().nonnegative(),
  firstReward: z.number().optional(),
  lastReward: z.number().optional(),
  meanReward: z.number().optional(),
  improved: z.boolean().optional(),
});

export type RewardTrend = z.infer<typeof rewardTrendSchema>;

export const trainUpdateStatusSchema = z.enum(["accepted", "accepted_stub", "skipped", "failed"]);

export type TrainUpdateStatus = z.infer<typeof trainUpdateStatusSchema>;

/** Summary of POST /train outcome for one training session. */
export const trainUpdateSummarySchema = z.object({
  trainUpdateApplied: z.boolean(),
  experienceCount: z.number().int().nonnegative(),
  status: trainUpdateStatusSchema,
  weightsUpdated: z.boolean().optional(),
  rewardTrend: rewardTrendSchema.optional(),
});

export type TrainUpdateSummary = z.infer<typeof trainUpdateSummarySchema>;

/**
 * Learning evidence exposed by API/UI when local_ai self-learning is active.
 * Stream A: schema only — not yet attached to POST /training/run (later streams).
 */
export const localAiLearningEvidenceSchema = z.object({
  sessionId: z.string().min(1).optional(),
  controllerVersion: z.string().min(1).optional(),
  policyVersion: policyVersionInfoSchema,
  checkpoint: controllerCheckpointInfoSchema.optional(),
  trainUpdate: trainUpdateSummarySchema,
  nextSuggestUsesUpdatedPolicy: z.boolean(),
  rewardTrend: rewardTrendSchema.optional(),
  criteria: z.array(selfLearningCriterionResultSchema).optional(),
});

export type LocalAiLearningEvidence = z.infer<typeof localAiLearningEvidenceSchema>;

export function parsePolicyVersionInfo(value: unknown): PolicyVersionInfo {
  return policyVersionInfoSchema.parse(value);
}

export function parseControllerCheckpointInfo(value: unknown): ControllerCheckpointInfo {
  return controllerCheckpointInfoSchema.parse(value);
}

export function parseTrainUpdateSummary(value: unknown): TrainUpdateSummary {
  return trainUpdateSummarySchema.parse(value);
}

export function parseLocalAiLearningEvidence(value: unknown): LocalAiLearningEvidence {
  return localAiLearningEvidenceSchema.parse(value);
}

/** Derive checkpoint id from policy version — controller may use file path in later streams. */
export function buildCheckpointId(policyVersion: number): string {
  return `policy-v${policyVersion}`;
}

export function buildPolicyVersionInfo(before: number, after: number): PolicyVersionInfo {
  return policyVersionInfoSchema.parse({
    before,
    after,
    changed: after > before,
  });
}
