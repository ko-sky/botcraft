import { z } from "zod";

import { reachPointAttemptMetricsSchema } from "@modubot/domain";
import { simulationResultStatusSchema } from "@modubot/domain";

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
  /** Euclidean distance to 2D target point (reach_point_2d missions). */
  distanceToTargetMeters: z.number().nonnegative().optional(),
  finalPosition: z.object({ x: z.number(), y: z.number() }).optional(),
  /** Full 2D attempt geometry (reach_point_2d missions). */
  reachPoint: reachPointAttemptMetricsSchema.optional(),
});

export type TrainingMetrics = z.infer<typeof trainingMetricsSchema>;

export function parseTrainingMetrics(value: unknown): TrainingMetrics {
  return trainingMetricsSchema.parse(value);
}
