import { z } from "zod";

/** Session-level optimizer configuration (heuristic MVP — no AI weights). */
export const trainingConfigSchema = z.object({
  sessionId: z.string().min(1),
  robotId: z.string().min(1),
  sourceText: z.string().min(1),
  targetDistanceMeters: z.number().positive(),
  toleranceMeters: z.number().nonnegative(),
  /** Maximum simulation attempts including the initial baseline run. */
  maxRuns: z.number().int().positive().default(5),
  /** Stop early when a run achieves mission success inside tolerance. */
  stopOnSuccess: z.boolean().default(true),
  /** Minimum absolute distance error improvement (meters) required between consecutive runs. */
  minImprovementMeters: z.number().nonnegative().default(0.01),
});

export type TrainingConfig = z.infer<typeof trainingConfigSchema>;

export function parseTrainingConfig(value: unknown): TrainingConfig {
  return trainingConfigSchema.parse(value);
}

export const DEFAULT_TRAINING_MAX_RUNS = 5;

/** Builds a training config with MVP defaults from mission targets. */
export function createDefaultTrainingConfig(params: {
  sessionId: string;
  robotId: string;
  sourceText: string;
  targetDistanceMeters: number;
  toleranceMeters: number;
  maxRuns?: number;
  stopOnSuccess?: boolean;
  minImprovementMeters?: number;
}): TrainingConfig {
  return trainingConfigSchema.parse({
    sessionId: params.sessionId,
    robotId: params.robotId,
    sourceText: params.sourceText,
    targetDistanceMeters: params.targetDistanceMeters,
    toleranceMeters: params.toleranceMeters,
    maxRuns: params.maxRuns ?? DEFAULT_TRAINING_MAX_RUNS,
    stopOnSuccess: params.stopOnSuccess ?? true,
    minImprovementMeters: params.minImprovementMeters ?? 0.01,
  });
}
