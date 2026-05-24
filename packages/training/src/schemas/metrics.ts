import { simulationResultStatusSchema } from "@modubot/domain";
import { z } from "zod";

export const distanceDeviationSchema = z.enum(["undershoot", "overshoot", "on_target"]);

export type DistanceDeviation = z.infer<typeof distanceDeviationSchema>;

/** Physical mission outcome metrics for one simulated run. */
export const trainingMetricsSchema = z.object({
  missionStatus: simulationResultStatusSchema,
  targetDistanceMeters: z.number().positive(),
  toleranceMeters: z.number().nonnegative(),
  actualDistanceMeters: z.number().nonnegative(),
  /** Signed error: negative undershoot, positive overshoot. */
  errorMeters: z.number(),
  absoluteDistanceErrorMeters: z.number().nonnegative(),
  distanceDeviation: distanceDeviationSchema,
  durationMs: z.number().nonnegative(),
  batteryUsedWh: z.number().nonnegative(),
  telemetrySampleCount: z.number().int().nonnegative(),
  reason: z.string().nullable(),
});

export type TrainingMetrics = z.infer<typeof trainingMetricsSchema>;

export function parseTrainingMetrics(value: unknown): TrainingMetrics {
  return trainingMetricsSchema.parse(value);
}
