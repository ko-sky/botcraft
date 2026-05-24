import type { LocalAiCompatibility, TrainingPatchStrategyId } from "./training-api";

export const TRAINING_STRATEGY_OPTIONS = [
  {
    id: "heuristic" as const,
    label: "Heuristic",
    description: "EPIC-07 drive-distance duration optimizer",
  },
  {
    id: "local_ai" as const,
    label: "Local AI",
    description: "Optional controller service (API-mediated)",
  },
] satisfies Array<{
  id: TrainingPatchStrategyId;
  label: string;
  description: string;
}>;

export function formatTrainingStrategyId(strategyId: TrainingPatchStrategyId): string {
  switch (strategyId) {
    case "heuristic":
      return "Heuristic";
    case "local_ai":
      return "Local AI";
  }
}

export function formatLocalAiDisabledReason(
  reason: Extract<LocalAiCompatibility, { enabled: false }>["reason"],
): string {
  switch (reason) {
    case "not_implemented":
      return "Not requested — heuristic training only";
    case "not_configured":
      return "Controller URL not configured";
  }
}

export function formatTrainUpdateStatus(
  status: Extract<LocalAiCompatibility, { enabled: true; available: true }>["trainUpdateStatus"],
): string {
  switch (status) {
    case "accepted":
      return "Controller accepted experience batch";
    case "accepted_stub":
      return "Controller accepted (stub/trainable baseline)";
    case "skipped":
      return "No experiences submitted";
    case "failed":
      return "Train/update request failed";
  }
}

export function describeLocalAiEvidence(localAi: LocalAiCompatibility): string {
  if (!localAi.enabled) {
    return formatLocalAiDisabledReason(localAi.reason);
  }

  if (!localAi.available) {
    return "Local AI controller was unavailable — heuristic fallback applied.";
  }

  const parts = [
    `Controller train steps: ${localAi.trainingSteps}`,
    `Policy version: ${localAi.policyVersion}`,
    `Experiences submitted: ${localAi.experiencesSubmitted}`,
    formatTrainUpdateStatus(localAi.trainUpdateStatus),
  ];

  if (localAi.controllerVersion !== undefined) {
    parts.unshift(`Controller version: ${localAi.controllerVersion}`);
  }

  return parts.join(" · ");
}
