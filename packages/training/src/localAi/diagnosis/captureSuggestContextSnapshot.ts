import type { LocalAiControllerContext } from "../boundary/schemas.js";
import type { InstructionPatch } from "../../instruction/schemas.js";

/** EPIC-09.1 Stream A — inspectable fields for each local_ai suggest call. */
export type SuggestContextSnapshot = {
  currentCandidateDurationMs: number;
  latestRunActualDistanceMeters: number;
  latestRunErrorMeters: number;
  targetDistanceMeters: number;
  previousPatchScale: number | null;
  patchSequence: number;
  latestRunId: string;
  latestRunIndex: number;
};

function meanMotorDurationMs(context: LocalAiControllerContext): number {
  const durations = context.currentCandidate.script.commands
    .filter((command) => command.op === "ROTATE")
    .map((command) => command.durationMs)
    .filter((value): value is number => typeof value === "number");

  if (durations.length === 0) {
    return 0;
  }

  return durations.reduce((sum, value) => sum + value, 0) / durations.length;
}

function previousPatchScale(appliedPatches: InstructionPatch[]): number | null {
  const lastPatch = appliedPatches.at(-1);
  if (lastPatch === undefined) {
    return null;
  }

  const withScale = lastPatch.changes.find(
    (change) => change.scaleFactor !== undefined && change.scaleFactor !== null,
  );

  return withScale?.scaleFactor ?? null;
}

export function captureSuggestContextSnapshot(
  context: LocalAiControllerContext,
): SuggestContextSnapshot {
  const metrics = context.latestRun.metrics;

  return {
    currentCandidateDurationMs: meanMotorDurationMs(context),
    latestRunActualDistanceMeters: metrics.actualDistanceMeters,
    latestRunErrorMeters: metrics.errorMeters,
    targetDistanceMeters: metrics.targetDistanceMeters,
    previousPatchScale: previousPatchScale(context.appliedPatches),
    patchSequence: context.patchSequence,
    latestRunId: context.latestRun.runId,
    latestRunIndex: context.latestRun.runIndex,
  };
}

export function computeHeuristicDurationScale(context: LocalAiControllerContext): number | null {
  const metrics = context.latestRun.metrics;
  if (metrics.distanceDeviation !== "undershoot") {
    return null;
  }

  const actual = metrics.actualDistanceMeters;
  if (actual <= 0) {
    return null;
  }

  const raw = metrics.targetDistanceMeters / actual;
  return Math.max(0.5, Math.min(4.0, raw));
}
