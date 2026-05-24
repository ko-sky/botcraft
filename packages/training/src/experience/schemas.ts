import { z } from "zod";

import { instructionCandidateSchema } from "../instruction/schemas.js";
import { instructionPatchSchema } from "../schemas/instructionPatchView.js";
import { trainingTelemetrySummarySchema } from "../schemas/telemetrySummary.js";

export const instructionPatchOutcomeSchema = z.enum(["applied", "rejected", "none"]);

export type InstructionPatchOutcome = z.infer<typeof instructionPatchOutcomeSchema>;

export const rewardComponentSchema = z.object({
  successBonus: z.number(),
  errorDelta: z.number(),
  patchValidity: z.number(),
  durationCost: z.number(),
  energyCost: z.number(),
  stabilityBonus: z.number(),
});

export type RewardComponents = z.infer<typeof rewardComponentSchema>;

/** RL-oriented reward for one instruction update transition — distinct from best-run score. */
export const instructionUpdateRewardSchema = z.object({
  total: z.number(),
  components: rewardComponentSchema,
});

export type InstructionUpdateReward = z.infer<typeof instructionUpdateRewardSchema>;

/**
 * Compact telemetry + metrics snapshot for controller learning input.
 * Derived from an executed run — not used directly as reward total.
 */
export const controllerLearningSummarySchema = z.object({
  runId: z.string().min(1),
  runIndex: z.number().int().nonnegative(),
  missionStatus: z.enum(["success", "failed"]),
  targetDistanceMeters: z.number().positive(),
  actualDistanceMeters: z.number().nonnegative(),
  absoluteDistanceErrorMeters: z.number().nonnegative(),
  distanceDeviation: z.enum(["undershoot", "overshoot", "on_target"]),
  durationMs: z.number().nonnegative(),
  batteryUsedWh: z.number().nonnegative(),
  telemetrySummary: trainingTelemetrySummarySchema,
});

export type ControllerLearningSummary = z.infer<typeof controllerLearningSummarySchema>;

/**
 * AI-ready experience linking a patch transition to physical outcome and reward.
 * Built from existing training session data — no HTTP or persistence.
 */
export const instructionUpdateExperienceSchema = z.object({
  experienceId: z.string().min(1),
  sessionId: z.string().min(1),
  sequenceIndex: z.number().int().nonnegative(),
  patchSequence: z.number().int().nonnegative(),
  previousCandidate: instructionCandidateSchema,
  appliedPatch: instructionPatchSchema.nullable(),
  patchOutcome: instructionPatchOutcomeSchema,
  previousRunId: z.string().min(1).nullable(),
  outcomeRunId: z.string().min(1).nullable(),
  previousLearningSummary: controllerLearningSummarySchema.nullable(),
  outcomeLearningSummary: controllerLearningSummarySchema.nullable(),
  nextCandidate: instructionCandidateSchema.nullable(),
  missionSucceeded: z.boolean(),
  absoluteErrorDeltaMeters: z.number().nullable(),
  reward: instructionUpdateRewardSchema,
});

export type InstructionUpdateExperience = z.infer<typeof instructionUpdateExperienceSchema>;

export const instructionExperienceSessionViewSchema = z.object({
  sessionId: z.string().min(1),
  experiences: z.array(instructionUpdateExperienceSchema),
  totalReward: z.number(),
  experienceCount: z.number().int().nonnegative(),
  appliedPatchCount: z.number().int().nonnegative(),
  rejectedPatchCount: z.number().int().nonnegative(),
});

export type InstructionExperienceSessionView = z.infer<
  typeof instructionExperienceSessionViewSchema
>;

export function parseInstructionUpdateExperience(value: unknown): InstructionUpdateExperience {
  return instructionUpdateExperienceSchema.parse(value);
}

export function parseInstructionExperienceSessionView(
  value: unknown,
): InstructionExperienceSessionView {
  return instructionExperienceSessionViewSchema.parse(value);
}
