import { z } from "zod";

import { distanceDeviationSchema } from "./metrics.js";

/** Deterministic composite score for comparing training runs — higher is better. */
export const trainingScoreSchema = z.object({
  value: z.number(),
  /** Mission physically succeeded inside the tolerance band. */
  success: z.boolean(),
  absoluteDistanceErrorMeters: z.number().nonnegative(),
  signedDistanceErrorMeters: z.number(),
  distanceDeviation: distanceDeviationSchema,
  batteryUsedWh: z.number().nonnegative(),
  durationMs: z.number().nonnegative(),
});

export type TrainingScore = z.infer<typeof trainingScoreSchema>;

export function parseTrainingScore(value: unknown): TrainingScore {
  return trainingScoreSchema.parse(value);
}
