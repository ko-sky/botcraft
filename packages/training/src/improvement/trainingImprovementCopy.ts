import type { TrainingLoopStopReason } from "../schemas/loop.js";

export const IMPROVEMENT_EPSILON = 1e-9;

export function computeLatestRunErrorDeltaMeters(
  previousAbsoluteErrorMeters: number,
  latestAbsoluteErrorMeters: number,
): number {
  return previousAbsoluteErrorMeters - latestAbsoluteErrorMeters;
}

export function isLatestRunWorsened(latestRunErrorDeltaMeters: number): boolean {
  return latestRunErrorDeltaMeters < -IMPROVEMENT_EPSILON;
}

export function formatWorsenedByMeters(latestRunErrorDeltaMeters: number): number {
  return Math.abs(latestRunErrorDeltaMeters);
}

export function formatLatestPatchWorseningMessage(latestRunErrorDeltaMeters: number): string {
  const worsenedBy = formatWorsenedByMeters(latestRunErrorDeltaMeters);
  return `Last patch worsened absolute error by ${worsenedBy.toFixed(3)} m; best known instruction preserved.`;
}

export function formatBestImprovementMessage(errorReductionMeters: number): string {
  return `Absolute distance error improved by ${errorReductionMeters.toFixed(3)} m.`;
}

export function formatNoFurtherImprovementMessage(): string {
  return "No further improvement above threshold.";
}

export type ImprovementHeadlineInput = {
  errorReductionMeters: number;
  latestRunErrorDeltaMeters?: number;
  minImprovementMeters?: number;
};

export function formatImprovementHeadline(input: ImprovementHeadlineInput): string {
  const minImprovement = input.minImprovementMeters ?? 0.01;

  if (
    input.latestRunErrorDeltaMeters !== undefined &&
    isLatestRunWorsened(input.latestRunErrorDeltaMeters)
  ) {
    return formatLatestPatchWorseningMessage(input.latestRunErrorDeltaMeters);
  }

  if (input.errorReductionMeters >= minImprovement) {
    return formatBestImprovementMessage(input.errorReductionMeters);
  }

  return formatNoFurtherImprovementMessage();
}

export type NoImprovementStopMessageInput = {
  latestRunErrorDeltaMeters: number;
  minImprovementMeters: number;
};

export function formatNoImprovementStopMessage(input: NoImprovementStopMessageInput): string {
  if (isLatestRunWorsened(input.latestRunErrorDeltaMeters)) {
    return formatLatestPatchWorseningMessage(input.latestRunErrorDeltaMeters);
  }

  return formatNoFurtherImprovementMessage();
}

export type StopReasonDetailInput = {
  stopReason: TrainingLoopStopReason;
  latestRunErrorDeltaMeters?: number;
  bestKnownPreserved?: boolean;
};

export function formatStopReasonDetail(input: StopReasonDetailInput): string | null {
  if (input.stopReason !== "no_improvement") {
    return null;
  }

  if (
    input.latestRunErrorDeltaMeters !== undefined &&
    isLatestRunWorsened(input.latestRunErrorDeltaMeters) &&
    input.bestKnownPreserved === true
  ) {
    return "Latest patch worsened result; selected previous best known instruction.";
  }

  return null;
}

const STOP_REASON_LABELS: Record<TrainingLoopStopReason, string> = {
  success: "Mission success inside tolerance band",
  max_runs_reached: "Maximum training runs reached",
  patch_rejected: "Instruction patch rejected by DSL validation",
  no_improvement: "No further improvement possible",
  simulation_error: "Training stopped due to simulation error",
};

export function formatStopReasonLabel(input: StopReasonDetailInput): string {
  const base = STOP_REASON_LABELS[input.stopReason];
  const detail = formatStopReasonDetail(input);
  return detail === null ? base : `${base} — ${detail}`;
}

export function computeBestKnownPreserved(params: {
  runs: readonly { runId: string }[];
  bestRun: { runId: string } | null;
}): boolean {
  if (params.runs.length === 0 || params.bestRun === null) {
    return false;
  }

  const lastRun = params.runs[params.runs.length - 1]!;
  return params.bestRun.runId !== lastRun.runId;
}
