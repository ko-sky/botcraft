import { z } from "zod";

/** Compact telemetry summary attached to a training run (not full replay). */
export const trainingTelemetrySummarySchema = z.object({
  sampleCount: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
  finalDistanceMeters: z.number().nonnegative(),
  finalVelocityMps: z.number().nonnegative(),
  finalBatteryRemainingWh: z.number().nonnegative(),
});

export type TrainingTelemetrySummary = z.infer<typeof trainingTelemetrySummarySchema>;

export function parseTrainingTelemetrySummary(value: unknown): TrainingTelemetrySummary {
  return trainingTelemetrySummarySchema.parse(value);
}
