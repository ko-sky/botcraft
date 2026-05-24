import { z } from "zod";

import type { TrainingMetrics } from "../../schemas/metrics.js";
import { LOCAL_AI_DEFAULT_POLICY_HEAD_ID } from "../constants.js";
import {
  PHYSICAL_SCALE_GUARD_MAX_RATIO_FROM_EXPECTED,
  PHYSICAL_SCALE_GUARD_MIN_ACTUAL_METERS,
  PHYSICAL_SCALE_GUARD_MIN_RATIO_FROM_EXPECTED,
} from "./physicalScaleGuardConstants.js";

export const localAiSafetyGuardActionSchema = z.enum([
  "fallback_to_heuristic",
  "rejected",
  "clamped",
]);

export type LocalAiSafetyGuardAction = z.infer<typeof localAiSafetyGuardActionSchema>;

export const localAiSafetyGuardEvidenceSchema = z.object({
  applied: z.literal(true),
  reason: z.literal("unsafe_physical_scale"),
  aiScale: z.number().positive(),
  expectedScale: z.number().positive(),
  action: localAiSafetyGuardActionSchema,
});

export type LocalAiSafetyGuardEvidence = z.infer<typeof localAiSafetyGuardEvidenceSchema>;

export type PhysicalScaleGuardInput = {
  aiScale: number;
  metrics: TrainingMetrics;
  policyHeadId?: string;
  missionType?: string;
};

export type PhysicalScaleGuardEvaluation = {
  applies: boolean;
  safe: boolean;
  expectedScale: number | null;
  aiScale: number;
  ratioFromExpected: number | null;
};

export function computeExpectedProportionalScale(params: {
  actualDistanceMeters: number;
  targetDistanceMeters: number;
}): number {
  const actual = Math.max(params.actualDistanceMeters, PHYSICAL_SCALE_GUARD_MIN_ACTUAL_METERS);
  return params.targetDistanceMeters / actual;
}

/** Guard applies only to drive_distance undershoot with motor_duration_v1 head. */
export function evaluatePhysicalScaleGuard(
  input: PhysicalScaleGuardInput,
): PhysicalScaleGuardEvaluation {
  const policyHeadId = input.policyHeadId ?? LOCAL_AI_DEFAULT_POLICY_HEAD_ID;
  const missionType = input.missionType ?? "drive_distance";

  if (
    policyHeadId !== LOCAL_AI_DEFAULT_POLICY_HEAD_ID ||
    missionType !== "drive_distance" ||
    input.metrics.distanceDeviation !== "undershoot"
  ) {
    return {
      applies: false,
      safe: true,
      expectedScale: null,
      aiScale: input.aiScale,
      ratioFromExpected: null,
    };
  }

  const expectedScale = computeExpectedProportionalScale({
    actualDistanceMeters: input.metrics.actualDistanceMeters,
    targetDistanceMeters: input.metrics.targetDistanceMeters,
  });

  const ratioFromExpected = input.aiScale / expectedScale;
  const safe =
    ratioFromExpected >= PHYSICAL_SCALE_GUARD_MIN_RATIO_FROM_EXPECTED &&
    ratioFromExpected <= PHYSICAL_SCALE_GUARD_MAX_RATIO_FROM_EXPECTED;

  return {
    applies: true,
    safe,
    expectedScale,
    aiScale: input.aiScale,
    ratioFromExpected,
  };
}

export function buildUnsafePhysicalScaleGuardEvidence(params: {
  aiScale: number;
  expectedScale: number;
  action: LocalAiSafetyGuardAction;
}): LocalAiSafetyGuardEvidence {
  return localAiSafetyGuardEvidenceSchema.parse({
    applied: true,
    reason: "unsafe_physical_scale",
    aiScale: params.aiScale,
    expectedScale: params.expectedScale,
    action: params.action,
  });
}
