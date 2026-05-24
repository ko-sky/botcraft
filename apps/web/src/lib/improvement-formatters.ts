import type { TrainingRunSuccessData } from "./training-api";

type StopReasonContext = Pick<
  TrainingRunSuccessData["improvementSummary"],
  "latestRunErrorDeltaMeters" | "bestKnownPreserved"
>;

export function formatStopReasonDetail(
  reason: TrainingRunSuccessData["stopReason"],
  context?: StopReasonContext,
): string | null {
  if (reason !== "no_improvement") {
    return null;
  }

  if (
    context?.latestRunErrorDeltaMeters !== undefined &&
    context.latestRunErrorDeltaMeters < 0 &&
    context.bestKnownPreserved === true
  ) {
    return "Latest patch worsened result; selected previous best known instruction.";
  }

  return null;
}

export function formatStopReason(
  reason: TrainingRunSuccessData["stopReason"],
  context?: StopReasonContext,
): string {
  const baseLabels: Record<TrainingRunSuccessData["stopReason"], string> = {
    success: "Mission success inside tolerance band",
    max_runs_reached: "Maximum training runs reached",
    patch_rejected: "Instruction patch rejected by DSL validation",
    no_improvement: "No further improvement possible",
    simulation_error: "Training stopped due to simulation error",
  };

  const detail = formatStopReasonDetail(reason, context);
  return detail === null ? baseLabels[reason] : `${baseLabels[reason]} — ${detail}`;
}

export function formatImprovementSummaryCopy(
  summary: TrainingRunSuccessData["improvementSummary"],
): string {
  return summary.improvementHeadline;
}
