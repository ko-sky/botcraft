import type { TrainingLoopResult } from "../schemas/loop.js";
import { buildInstructionExperiencesFromLoopResult } from "../experience/buildInstructionUpdateExperience.js";
import type { InstructionExperienceSessionView } from "../experience/schemas.js";
import { buildInstructionSessionView } from "./adapters.js";
import type { InstructionPatch, InstructionSessionView } from "./schemas.js";

/** Placeholder for EPIC-08 local AI — heuristic default (no controller requested). */
export const LOCAL_AI_NOT_IMPLEMENTED = {
  enabled: false as const,
  available: false as const,
  reason: "not_implemented" as const,
};

export type LocalAiDisabledCompatibility = typeof LOCAL_AI_NOT_IMPLEMENTED;

export type LocalAiActiveCompatibility = {
  enabled: true;
  available: true;
  controllerVersion?: string;
  trainingSteps: number;
  policyVersion: number;
  experiencesSubmitted: number;
  trainUpdateStatus: "accepted" | "accepted_stub" | "skipped" | "failed";
};

export type LocalAiFallbackCompatibility = {
  enabled: true;
  available: false;
  reason: "unavailable";
  usedFallback: true;
};

export type LocalAiCompatibility =
  | LocalAiDisabledCompatibility
  | LocalAiActiveCompatibility
  | LocalAiFallbackCompatibility;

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
  options: { localAi?: LocalAiCompatibility } = {},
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
    localAi: options.localAi ?? LOCAL_AI_NOT_IMPLEMENTED,
  };
}

/** Additive AI-ready experience view — does not alter loop result or heuristic path. */
export function buildTrainingExperienceView(
  loopResult: TrainingLoopResult,
  options: { rejectedPatch?: InstructionPatch | null } = {},
): InstructionExperienceSessionView {
  return buildInstructionExperiencesFromLoopResult(loopResult, options);
}
