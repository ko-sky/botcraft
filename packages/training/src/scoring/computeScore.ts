import {
  SCORE_TIER_FAILED_BASE,
  SCORE_TIER_SUCCESS_BASE,
  SCORE_WEIGHT_ABSOLUTE_ERROR,
  SCORE_WEIGHT_BATTERY,
  SCORE_WEIGHT_DURATION,
} from "../constants.js";
import type { TrainingMetrics } from "../schemas/metrics.js";
import type { TrainingScore } from "../schemas/score.js";
import { trainingScoreSchema } from "../schemas/score.js";

/**
 * Computes a deterministic composite score — **higher is better**.
 *
 * Tier 1: mission success inside tolerance dominates all failed runs.
 * Tier 2: within a tier, penalize absolute distance error, battery, and duration.
 */
export function computeTrainingScore(metrics: TrainingMetrics): TrainingScore {
  const baseTier =
    metrics.missionStatus === "success" ? SCORE_TIER_SUCCESS_BASE : SCORE_TIER_FAILED_BASE;

  const value =
    baseTier -
    metrics.absoluteDistanceErrorMeters * SCORE_WEIGHT_ABSOLUTE_ERROR -
    metrics.batteryUsedWh * SCORE_WEIGHT_BATTERY -
    metrics.durationMs * SCORE_WEIGHT_DURATION;

  return trainingScoreSchema.parse({
    value,
    success: metrics.missionStatus === "success",
    absoluteDistanceErrorMeters: metrics.absoluteDistanceErrorMeters,
    signedDistanceErrorMeters: metrics.errorMeters,
    distanceDeviation: metrics.distanceDeviation,
    batteryUsedWh: metrics.batteryUsedWh,
    durationMs: metrics.durationMs,
  });
}

/** @deprecated Use {@link computeTrainingScore} — alias for spec wording. */
export const scoreTrainingRun = computeTrainingScore;

export type { TrainingScore };
