import type { LocalAiCompatibility, TrainingPatchStrategyId } from "./training-api";

export type SelfLearningEvidenceView = {
  strategyLabel: string;
  controllerStatusLabel: string;
  controllerStatusTone: "success" | "warning" | "neutral";
  headline: string;
  policyVersionLabel: string | null;
  trainUpdateLabel: string | null;
  experienceCount: number | null;
  rewardMean: number | null;
  lossValue: number | null;
  checkpointId: string | null;
  nextSessionHint: string | null;
  showLearningDetails: boolean;
  isFallback: boolean;
};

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
      return "Train update skipped";
    case "failed":
      return "Train/update request failed";
  }
}

function formatSkippedReason(reason: string): string {
  switch (reason) {
    case "no_experiences":
      return "no experiences to submit";
    case "train_request_failed":
      return "controller train request failed";
    case "controller_unavailable":
      return "controller unavailable";
    case "zero_parameter_delta":
      return "no parameter change from batch";
    case "no_trainable_features":
      return "no trainable features in batch";
    default:
      return reason.replaceAll("_", " ");
  }
}

function isFallbackLocalAi(
  localAi: LocalAiCompatibility,
): localAi is Extract<LocalAiCompatibility, { usedFallback: true }> {
  return localAi.enabled && !localAi.available && "usedFallback" in localAi && localAi.usedFallback;
}

function isActiveLocalAi(
  localAi: LocalAiCompatibility,
): localAi is Extract<LocalAiCompatibility, { enabled: true; available: true }> {
  return localAi.enabled && localAi.available;
}

function resolveStrategyLabel(
  localAi: LocalAiCompatibility,
  requestedStrategy: TrainingPatchStrategyId,
): string {
  if (!localAi.enabled) {
    return "Heuristic";
  }

  if (isFallbackLocalAi(localAi)) {
    return "Heuristic (fallback)";
  }

  if (isActiveLocalAi(localAi)) {
    return "Local AI";
  }

  return formatTrainingStrategyId(requestedStrategy);
}

function resolveControllerStatus(localAi: LocalAiCompatibility): {
  label: string;
  tone: SelfLearningEvidenceView["controllerStatusTone"];
} {
  if (!localAi.enabled) {
    return { label: "Not used", tone: "neutral" };
  }

  if (isFallbackLocalAi(localAi)) {
    return { label: "Unavailable — fallback to heuristic", tone: "warning" };
  }

  if (isActiveLocalAi(localAi)) {
    return { label: "Available", tone: "success" };
  }

  return { label: "Unavailable", tone: "warning" };
}

function resolvePolicyVersionLabel(localAi: LocalAiCompatibility): string | null {
  if (!isActiveLocalAi(localAi)) {
    return null;
  }

  if (localAi.controller !== undefined) {
    return `v${localAi.controller.policyVersionBefore} → v${localAi.controller.policyVersionAfter}`;
  }

  return `v${localAi.policyVersion}`;
}

function resolveTrainUpdateLabel(localAi: LocalAiCompatibility): string | null {
  if (!isActiveLocalAi(localAi)) {
    return null;
  }

  const learning = localAi.learning;

  if (learning?.updateApplied === true) {
    return "Policy updated";
  }

  if (learning?.trainCalled === true && learning.updateApplied === false) {
    const reason =
      learning.skippedReason !== undefined && learning.skippedReason !== null
        ? ` (${formatSkippedReason(learning.skippedReason)})`
        : "";
    return `Learning skipped${reason}`;
  }

  switch (localAi.trainUpdateStatus) {
    case "accepted":
    case "accepted_stub":
      return "Policy updated";
    case "failed":
      return "Train update failed";
    case "skipped":
      return "Learning skipped";
  }
}

function resolveExperienceCount(localAi: LocalAiCompatibility): number | null {
  if (!isActiveLocalAi(localAi)) {
    return isFallbackLocalAi(localAi) ? (localAi.learning?.experienceCount ?? 0) : null;
  }

  return localAi.learning?.experienceCount ?? localAi.experiencesSubmitted;
}

function resolveRewardMean(localAi: LocalAiCompatibility): number | null {
  if (isActiveLocalAi(localAi)) {
    return localAi.learning?.rewardMean ?? null;
  }

  return null;
}

function resolveLossValue(localAi: LocalAiCompatibility): number | null {
  if (isActiveLocalAi(localAi)) {
    const loss = localAi.learning?.lossValue;
    return loss === undefined ? null : loss;
  }

  return null;
}

function resolveCheckpointId(localAi: LocalAiCompatibility): string | null {
  if (!isActiveLocalAi(localAi)) {
    return null;
  }

  return localAi.controller?.checkpointIdAfter ?? null;
}

function resolveNextSessionHint(localAi: LocalAiCompatibility): string | null {
  if (!isActiveLocalAi(localAi)) {
    return null;
  }

  const policyAfter =
    localAi.controller?.policyVersionAfter ??
    (localAi.learning?.updateApplied ? localAi.policyVersion : undefined);

  if (policyAfter === undefined) {
    return null;
  }

  return `Next local_ai run will use policy v${policyAfter}`;
}

/** Pure view-model for the Self-Learning Evidence panel (EPIC-09 Stream G). */
export function buildSelfLearningEvidenceView(
  localAi: LocalAiCompatibility,
  requestedStrategy: TrainingPatchStrategyId,
): SelfLearningEvidenceView {
  const isFallback = isFallbackLocalAi(localAi);
  const controllerStatus = resolveControllerStatus(localAi);

  if (!localAi.enabled) {
    return {
      strategyLabel: "Heuristic",
      controllerStatusLabel: controllerStatus.label,
      controllerStatusTone: controllerStatus.tone,
      headline: "Self-learning not used; heuristic baseline selected.",
      policyVersionLabel: null,
      trainUpdateLabel: null,
      experienceCount: null,
      rewardMean: null,
      lossValue: null,
      checkpointId: null,
      nextSessionHint: null,
      showLearningDetails: false,
      isFallback: false,
    };
  }

  if (isFallback) {
    const skippedReason = localAi.learning?.skippedReason;

    return {
      strategyLabel: resolveStrategyLabel(localAi, requestedStrategy),
      controllerStatusLabel: controllerStatus.label,
      controllerStatusTone: controllerStatus.tone,
      headline: "Fallback to heuristic — controller was unavailable for this session.",
      policyVersionLabel: null,
      trainUpdateLabel:
        skippedReason !== undefined && skippedReason !== null
          ? `Learning skipped (${formatSkippedReason(skippedReason)})`
          : "Learning skipped",
      experienceCount: localAi.learning?.experienceCount ?? 0,
      rewardMean: null,
      lossValue: null,
      checkpointId: null,
      nextSessionHint: null,
      showLearningDetails: true,
      isFallback: true,
    };
  }

  if (isActiveLocalAi(localAi)) {
    const trainUpdateLabel = resolveTrainUpdateLabel(localAi);

    return {
      strategyLabel: resolveStrategyLabel(localAi, requestedStrategy),
      controllerStatusLabel: controllerStatus.label,
      controllerStatusTone: controllerStatus.tone,
      headline:
        localAi.learning?.updateApplied === true
          ? "Controller policy checkpoint updated from submitted experiences."
          : "Local AI session completed — see train update status below.",
      policyVersionLabel: resolvePolicyVersionLabel(localAi),
      trainUpdateLabel,
      experienceCount: resolveExperienceCount(localAi),
      rewardMean: resolveRewardMean(localAi),
      lossValue: resolveLossValue(localAi),
      checkpointId: resolveCheckpointId(localAi),
      nextSessionHint: resolveNextSessionHint(localAi),
      showLearningDetails: true,
      isFallback: false,
    };
  }

  return {
    strategyLabel: resolveStrategyLabel(localAi, requestedStrategy),
    controllerStatusLabel: controllerStatus.label,
    controllerStatusTone: controllerStatus.tone,
    headline: "Local AI was requested but controller status is unknown.",
    policyVersionLabel: null,
    trainUpdateLabel: null,
    experienceCount: null,
    rewardMean: null,
    lossValue: null,
    checkpointId: null,
    nextSessionHint: null,
    showLearningDetails: false,
    isFallback: false,
  };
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
    resolvePolicyVersionLabel(localAi) ?? `Policy version: v${localAi.policyVersion}`,
    `Experiences submitted: ${localAi.experiencesSubmitted}`,
    resolveTrainUpdateLabel(localAi) ?? formatTrainUpdateStatus(localAi.trainUpdateStatus),
  ];

  if (localAi.controllerVersion !== undefined) {
    parts.unshift(`Controller version: ${localAi.controllerVersion}`);
  }

  return parts.join(" · ");
}
