import type { BestRunSelection } from "../schemas/bestRunSelection.js";
import { bestRunSelectionSchema } from "../schemas/bestRunSelection.js";
import type { TrainingRun } from "../schemas/run.js";
import { compareTrainingScores } from "./compareScores.js";

function buildSelectionReason(run: TrainingRun): string {
  if (run.score.success) {
    return `Mission success inside ±${run.metrics.toleranceMeters} m band with ${run.metrics.absoluteDistanceErrorMeters.toFixed(3)} m absolute error.`;
  }

  return `Best failed attempt (${run.metrics.distanceDeviation}) with ${run.metrics.absoluteDistanceErrorMeters.toFixed(3)} m absolute error.`;
}

/**
 * Compares two training runs using score axes, then earlier {@link TrainingRun.runIndex} as tie-breaker.
 * @returns positive if `a` is better than `b`.
 */
export function compareTrainingRuns(a: TrainingRun, b: TrainingRun): number {
  const scoreComparison = compareTrainingScores(a.score, b.score);

  if (scoreComparison !== 0) {
    return scoreComparison;
  }

  return b.runIndex - a.runIndex;
}

/** Selects the best run from a session using deterministic priority rules. */
export function selectBestRun(runs: readonly TrainingRun[]): BestRunSelection | null {
  if (runs.length === 0) {
    return null;
  }

  let bestRun = runs[0]!;

  for (let index = 1; index < runs.length; index += 1) {
    const candidate = runs[index]!;

    if (compareTrainingRuns(candidate, bestRun) > 0) {
      bestRun = candidate;
    }
  }

  return bestRunSelectionSchema.parse({
    runId: bestRun.runId,
    runIndex: bestRun.runIndex,
    scriptVersion: bestRun.scriptVersion,
    score: bestRun.score,
    missionStatus: bestRun.missionStatus,
    selectionReason: buildSelectionReason(bestRun),
  });
}

/** @deprecated Use {@link selectBestRun} — alias for spec wording. */
export const selectBestTrainingRun = selectBestRun;

export type { BestRunSelection };
