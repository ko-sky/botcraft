import { simulationResultStatusSchema } from "@modubot/domain";
import { moduleScriptSchema } from "@modubot/dsl";
import { z } from "zod";

import { trainingMetricsSchema } from "./metrics.js";
import { trainingScoreSchema } from "./score.js";
import { trainingTelemetrySummarySchema } from "./telemetrySummary.js";

/** Lifecycle of a single training run record (not the physical mission outcome). */
export const trainingRunStatusSchema = z.enum(["pending", "completed", "error"]);

export type TrainingRunStatus = z.infer<typeof trainingRunStatusSchema>;

/**
 * One optimizer iteration: script version + simulation outcome + score.
 * Physical mission success/failure is on {@link TrainingRun.missionStatus}, distinct from
 * {@link TrainingRun.status} (whether the run record completed).
 */
export const trainingRunSchema = z.object({
  runId: z.string().min(1),
  runIndex: z.number().int().nonnegative(),
  scriptVersion: z.string().min(1),
  script: moduleScriptSchema,
  status: trainingRunStatusSchema,
  metrics: trainingMetricsSchema,
  score: trainingScoreSchema,
  missionStatus: simulationResultStatusSchema,
  reason: z.string().nullable(),
  telemetrySummary: trainingTelemetrySummarySchema,
});

export type TrainingRun = z.infer<typeof trainingRunSchema>;

export function parseTrainingRun(value: unknown): TrainingRun {
  return trainingRunSchema.parse(value);
}
