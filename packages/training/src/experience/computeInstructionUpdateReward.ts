import type { InstructionPatch } from "../schemas/instructionPatchView.js";
import type { TrainingRun } from "../schemas/run.js";
import {
  REWARD_BATTERY_COST_WEIGHT,
  REWARD_DURATION_COST_WEIGHT,
  REWARD_ERROR_IMPROVEMENT_WEIGHT,
  REWARD_ERROR_WORSENING_WEIGHT,
  REWARD_INVALID_PATCH_PENALTY,
  REWARD_STABILITY_BONUS,
  REWARD_STABILITY_MIN_IMPROVEMENT_METERS,
  REWARD_SUCCESS_BONUS,
} from "./constants.js";
import type {
  InstructionPatchOutcome,
  InstructionUpdateReward,
  RewardComponents,
} from "./schemas.js";
import { instructionUpdateRewardSchema } from "./schemas.js";

export type ComputeInstructionUpdateRewardParams = {
  previousRun: TrainingRun | null;
  outcomeRun: TrainingRun | null;
  patch: InstructionPatch | null;
  patchOutcome: InstructionPatchOutcome;
  /** Absolute error improvement from the transition before this one (for stability bonus). */
  priorTransitionErrorDeltaMeters?: number | null;
};

function computeErrorDeltaComponent(
  previousRun: TrainingRun | null,
  outcomeRun: TrainingRun | null,
): number {
  if (previousRun === null || outcomeRun === null) {
    return 0;
  }

  const delta =
    previousRun.metrics.absoluteDistanceErrorMeters -
    outcomeRun.metrics.absoluteDistanceErrorMeters;

  if (delta > 0) {
    return delta * REWARD_ERROR_IMPROVEMENT_WEIGHT;
  }

  if (delta < 0) {
    return delta * REWARD_ERROR_WORSENING_WEIGHT;
  }

  return 0;
}

function computePatchValidityComponent(
  patch: InstructionPatch | null,
  patchOutcome: InstructionPatchOutcome,
): number {
  if (patchOutcome === "rejected") {
    return REWARD_INVALID_PATCH_PENALTY;
  }

  if (patch === null) {
    return 0;
  }

  if (patch.status === "rejected" || patch.validationState === "rejected") {
    return REWARD_INVALID_PATCH_PENALTY;
  }

  return 0;
}

function computeStabilityBonus(
  errorDeltaMeters: number | null,
  priorTransitionErrorDeltaMeters: number | null | undefined,
): number {
  if (errorDeltaMeters === null || priorTransitionErrorDeltaMeters === null) {
    return 0;
  }

  if (priorTransitionErrorDeltaMeters === undefined) {
    return 0;
  }

  if (
    errorDeltaMeters >= REWARD_STABILITY_MIN_IMPROVEMENT_METERS &&
    priorTransitionErrorDeltaMeters >= REWARD_STABILITY_MIN_IMPROVEMENT_METERS
  ) {
    return REWARD_STABILITY_BONUS;
  }

  return 0;
}

/**
 * Compute RL-oriented reward from physical mission outcome — not HTTP success.
 * Invalid/rejected patches are penalized; tolerance-band success is strongly rewarded.
 */
export function computeInstructionUpdateReward(
  params: ComputeInstructionUpdateRewardParams,
): InstructionUpdateReward {
  const { previousRun, outcomeRun, patch, patchOutcome } = params;

  const successBonus = outcomeRun?.missionStatus === "success" ? REWARD_SUCCESS_BONUS : 0;

  const absoluteErrorDeltaMeters =
    previousRun !== null && outcomeRun !== null
      ? previousRun.metrics.absoluteDistanceErrorMeters -
        outcomeRun.metrics.absoluteDistanceErrorMeters
      : null;

  const errorDelta = computeErrorDeltaComponent(previousRun, outcomeRun);
  const patchValidity = computePatchValidityComponent(patch, patchOutcome);

  const durationCost =
    outcomeRun !== null ? -outcomeRun.metrics.durationMs * REWARD_DURATION_COST_WEIGHT : 0;

  const energyCost =
    outcomeRun !== null ? -outcomeRun.metrics.batteryUsedWh * REWARD_BATTERY_COST_WEIGHT : 0;

  const stabilityBonus = computeStabilityBonus(
    absoluteErrorDeltaMeters,
    params.priorTransitionErrorDeltaMeters,
  );

  const components: RewardComponents = {
    successBonus,
    errorDelta,
    patchValidity,
    durationCost,
    energyCost,
    stabilityBonus,
  };

  const total =
    components.successBonus +
    components.errorDelta +
    components.patchValidity +
    components.durationCost +
    components.energyCost +
    components.stabilityBonus;

  return instructionUpdateRewardSchema.parse({ total, components });
}
