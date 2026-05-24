import type { TrainingRun } from "../../schemas/run.js";

import { runsShareMotorPattern } from "./motorPattern.js";

export type DurationBracket = {
  lowerRun: TrainingRun;
  upperRun: TrainingRun;
};

export type FindDurationBracketParams = {
  runs: readonly TrainingRun[];
  targetDistanceMeters: number;
};

/**
 * Finds one undershoot and one overshoot run that bracket the target distance.
 * Both runs must share the same motor speed and left/right duration pattern.
 */
export function findDurationBracket(params: FindDurationBracketParams): DurationBracket | null {
  const { runs, targetDistanceMeters } = params;

  if (runs.length < 2) {
    return null;
  }

  const undershootRuns = runs.filter(
    (run) => run.metrics.actualDistanceMeters < targetDistanceMeters,
  );
  const overshootRuns = runs.filter(
    (run) => run.metrics.actualDistanceMeters > targetDistanceMeters,
  );

  if (undershootRuns.length === 0 || overshootRuns.length === 0) {
    return null;
  }

  const lowerRun = undershootRuns.reduce((best, run) =>
    run.metrics.actualDistanceMeters > best.metrics.actualDistanceMeters ? run : best,
  );

  let bestPair: DurationBracket | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;

  for (const upperRun of overshootRuns) {
    if (upperRun.metrics.actualDistanceMeters <= lowerRun.metrics.actualDistanceMeters) {
      continue;
    }

    if (!runsShareMotorPattern(lowerRun, upperRun)) {
      continue;
    }

    const span = upperRun.metrics.actualDistanceMeters - lowerRun.metrics.actualDistanceMeters;

    if (span < bestSpan) {
      bestSpan = span;
      bestPair = { lowerRun, upperRun };
    }
  }

  return bestPair;
}

export function canAttemptBracketRecovery(
  runs: readonly TrainingRun[],
  latestRun: TrainingRun,
  targetDistanceMeters: number,
): boolean {
  if (latestRun.metrics.distanceDeviation !== "overshoot") {
    return false;
  }

  return findDurationBracket({ runs, targetDistanceMeters }) !== null;
}
