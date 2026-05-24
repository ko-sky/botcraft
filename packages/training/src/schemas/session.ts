import { z } from "zod";

import { bestRunSelectionSchema } from "./bestRunSelection.js";
import { trainingConfigSchema } from "./config.js";
import { trainingIssueSchema } from "./issues.js";
import { trainingRunSchema } from "./run.js";

export const trainingSessionStatusSchema = z.enum(["idle", "running", "completed", "failed"]);

export type TrainingSessionStatus = z.infer<typeof trainingSessionStatusSchema>;

/** In-memory training session aggregate (persistence deferred). */
export const trainingSessionSchema = z.object({
  sessionId: z.string().min(1),
  config: trainingConfigSchema,
  status: trainingSessionStatusSchema,
  runs: z.array(trainingRunSchema),
  bestRun: bestRunSelectionSchema.nullable(),
  issues: z.array(trainingIssueSchema),
});

export type TrainingSession = z.infer<typeof trainingSessionSchema>;

export function parseTrainingSession(value: unknown): TrainingSession {
  return trainingSessionSchema.parse(value);
}
