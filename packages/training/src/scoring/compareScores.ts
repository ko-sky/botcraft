import type { TrainingScore } from "../schemas/score.js";

/**
 * Lexicographic comparison of training scores.
 * @returns positive if `a` is better than `b`, negative if worse, zero if tied on score axes.
 */
export function compareTrainingScores(a: TrainingScore, b: TrainingScore): number {
  if (a.success !== b.success) {
    return a.success ? 1 : -1;
  }

  if (a.absoluteDistanceErrorMeters !== b.absoluteDistanceErrorMeters) {
    return b.absoluteDistanceErrorMeters - a.absoluteDistanceErrorMeters;
  }

  if (a.batteryUsedWh !== b.batteryUsedWh) {
    return b.batteryUsedWh - a.batteryUsedWh;
  }

  if (a.durationMs !== b.durationMs) {
    return b.durationMs - a.durationMs;
  }

  return 0;
}

/** Returns true when `a` is strictly better than `b` on score axes (ignores run index). */
export function isTrainingScoreBetter(a: TrainingScore, b: TrainingScore): boolean {
  return compareTrainingScores(a, b) > 0;
}

/** Returns true when scores are equivalent on all comparison axes. */
export function areTrainingScoresEquivalent(a: TrainingScore, b: TrainingScore): boolean {
  return compareTrainingScores(a, b) === 0;
}
