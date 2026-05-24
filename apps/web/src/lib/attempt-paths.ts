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
  missionStatus: "success" | "failed";
};

/** Straight-drive MVP: end position lies on +X from origin (sim axis). */
export function resolveAttemptEndPoint(actualDistanceMeters: number): AttemptPathPoint {
  return {
    x: MISSION_MAP_START.x + actualDistanceMeters,
    y: MISSION_MAP_START.y,
  };
}

export function buildAttemptPathFromRun(
  run: TrainingRunRecord,
  bestRunId: string | null,
): AttemptPathView {
  return {
    runId: run.runId,
    runIndex: run.runIndex,
    start: { ...MISSION_MAP_START },
    end: resolveAttemptEndPoint(run.metrics.actualDistanceMeters),
    isBest: bestRunId === run.runId,
    missionStatus: run.missionStatus,
  };
}

export function buildAttemptPathsFromRuns(
  runs: readonly TrainingRunRecord[],
  bestRunId: string | null,
): AttemptPathView[] {
  return runs.map((run) => buildAttemptPathFromRun(run, bestRunId));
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
