import { MISSION_MAP_START, type MapTargetPoint } from "./mission-map";
import type { TrainingRunRecord } from "./training-api";

export type AttemptPathPoint = {
  x: number;
  y: number;
};

export type AttemptPathView = {
  runId: string;
  runIndex: number;
  start: AttemptPathPoint;
  end: AttemptPathPoint;
  isBest: boolean;
  isCurrent: boolean;
  missionStatus: "success" | "failed";
};

export type AttemptPathDisplayOptions = {
  selectedAttemptId: string | null;
  currentAttemptId: string | null;
  showBest: boolean;
  showCurrent: boolean;
  showRecent: boolean;
  showAll: boolean;
  recentLimit?: number;
};

/** Resolve attempt end position — prefer simulated final pose for reach-point missions. */
export function resolveAttemptEndPoint(run: TrainingRunRecord): AttemptPathPoint {
  const finalPosition = run.metrics.finalPosition;
  if (finalPosition !== undefined) {
    return { x: finalPosition.x, y: finalPosition.y };
  }

  return {
    x: MISSION_MAP_START.x + run.metrics.actualDistanceMeters,
    y: MISSION_MAP_START.y,
  };
}

export function buildAttemptPathFromRun(
  run: TrainingRunRecord,
  bestRunId: string | null,
  currentRunId: string | null = null,
): AttemptPathView {
  return {
    runId: run.runId,
    runIndex: run.runIndex,
    start: { ...MISSION_MAP_START },
    end: resolveAttemptEndPoint(run),
    isBest: bestRunId === run.runId,
    isCurrent: currentRunId === run.runId,
    missionStatus: run.missionStatus,
  };
}

export function buildAttemptPathsFromRuns(
  runs: readonly TrainingRunRecord[],
  bestRunId: string | null,
  currentRunId: string | null = runs.at(-1)?.runId ?? null,
): AttemptPathView[] {
  return runs.map((run) => buildAttemptPathFromRun(run, bestRunId, currentRunId));
}

export function filterAttemptPathsForDisplay(
  paths: readonly AttemptPathView[],
  options: AttemptPathDisplayOptions,
): AttemptPathView[] {
  if (options.showAll) {
    return [...paths];
  }

  const recentLimit = options.recentLimit ?? 20;
  const recentStartIndex = Math.max(0, paths.length - recentLimit);

  return paths.filter((path, index) => {
    if (path.runId === options.selectedAttemptId) {
      return true;
    }

    if (options.showBest && path.isBest) {
      return true;
    }

    if (options.showCurrent && path.runId === options.currentAttemptId) {
      return true;
    }

    return options.showRecent && index >= recentStartIndex;
  });
}

export function resolveDefaultSelectedAttemptId(
  runs: readonly TrainingRunRecord[],
  bestRunId: string | null,
): string | null {
  if (runs.length === 0) {
    return null;
  }

  if (bestRunId !== null && runs.some((run) => run.runId === bestRunId)) {
    return bestRunId;
  }

  return runs[runs.length - 1]?.runId ?? null;
}

export function distanceFromStartToTarget(target: MapTargetPoint | null): number | null {
  if (target === null) {
    return null;
  }

  return Math.hypot(target.x - MISSION_MAP_START.x, target.y - MISSION_MAP_START.y);
}
