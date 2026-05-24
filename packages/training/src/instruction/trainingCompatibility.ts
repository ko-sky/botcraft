import type { TrainingLoopResult } from "../schemas/loop.js";
import { buildInstructionSessionView } from "./adapters.js";
import type { InstructionPatch, InstructionSessionView } from "./schemas.js";

/** Placeholder for EPIC-08 local AI — always disabled until controller is implemented. */
export const LOCAL_AI_NOT_IMPLEMENTED = {
  enabled: false as const,
  available: false as const,
  reason: "not_implemented" as const,
};

export type LocalAiCompatibility = typeof LOCAL_AI_NOT_IMPLEMENTED;

/** Additive API compatibility view built from an existing loop result (Stream E). */
export type TrainingCompatibilityView = {
  instructionView: InstructionSessionView;
  trainingStrategy: TrainingLoopResult["trainingStrategy"];
  appliedInstructionPatches: InstructionPatch[];
  lastInstructionPatch: InstructionPatch | null;
  localAi: LocalAiCompatibility;
};

export function buildTrainingCompatibilityView(
  loopResult: TrainingLoopResult,
): TrainingCompatibilityView {
  const { appliedInstructionPatches, trainingStrategy } = loopResult;

  return {
    instructionView: buildInstructionSessionView(loopResult),
    trainingStrategy,
    appliedInstructionPatches,
    lastInstructionPatch:
      appliedInstructionPatches.length > 0
        ? appliedInstructionPatches[appliedInstructionPatches.length - 1]!
        : null,
    localAi: LOCAL_AI_NOT_IMPLEMENTED,
  };
}
