import { moduleScriptSchema } from "@modubot/dsl";
import { z } from "zod";

import { instructionPatchSchema } from "./instructionPatchView.js";
import { instructionPatchSourceSchema } from "./instructionPatchView.js";
import { trainingSessionSchema, trainingSessionStatusSchema } from "./session.js";

export const trainingLoopStrategySchema = z.object({
  strategyId: z.string().min(1),
  patchSource: instructionPatchSourceSchema,
  description: z.string().min(1),
});

export type TrainingLoopStrategy = z.infer<typeof trainingLoopStrategySchema>;

export const trainingLoopStopReasonSchema = z.enum([
  "success",
  "max_runs_reached",
  "patch_rejected",
  "no_improvement",
  "simulation_error",
]);

export type TrainingLoopStopReason = z.infer<typeof trainingLoopStopReasonSchema>;

/** Output of {@link runTrainingLoop} — session aggregate plus loop metadata. */
export const trainingLoopResultSchema = z.object({
  session: trainingSessionSchema,
  initialScript: moduleScriptSchema,
  bestScript: moduleScriptSchema.nullable(),
  finalStatus: trainingSessionStatusSchema,
  stopReason: trainingLoopStopReasonSchema,
  stopMessage: z.string().min(1),
  /** Patch strategy used for this session (Stream E). */
  trainingStrategy: trainingLoopStrategySchema,
  /** Instruction patches successfully applied between runs (Stream E). */
  appliedInstructionPatches: z.array(instructionPatchSchema),
});

export type TrainingLoopResult = z.infer<typeof trainingLoopResultSchema>;

export function parseTrainingLoopResult(value: unknown): TrainingLoopResult {
  return trainingLoopResultSchema.parse(value);
}
