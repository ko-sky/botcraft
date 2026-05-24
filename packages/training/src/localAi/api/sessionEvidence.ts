import { z } from "zod";

import type { LocalAiTrainUpdateResult } from "../client/types.js";
import { buildCheckpointId } from "../learning/evidenceSchemas.js";
import { localAiSafetyGuardEvidenceSchema } from "../safety/physicalScaleGuard.js";

/** Controller policy state captured around POST /train (EPIC-09 Stream D). */
export const localAiControllerSessionEvidenceSchema = z.object({
  controllerVersion: z.string().min(1),
  activePolicyHeadId: z.literal("motor_duration_v1"),
  policyVersionBefore: z.number().int().nonnegative(),
  policyVersionAfter: z.number().int().nonnegative(),
  checkpointIdBefore: z.string().min(1),
  checkpointIdAfter: z.string().min(1),
});

export type LocalAiControllerSessionEvidence = z.infer<
  typeof localAiControllerSessionEvidenceSchema
>;

/** Learning outcome for one training session (EPIC-09 Stream D). */
export const localAiLearningSessionEvidenceSchema = z.object({
  trainCalled: z.boolean(),
  updateApplied: z.boolean(),
  experienceCount: z.number().int().nonnegative(),
  rewardMean: z.number().optional(),
  lossValue: z.number().nullable().optional(),
  skippedReason: z.string().nullable().optional(),
});

export type LocalAiLearningSessionEvidence = z.infer<typeof localAiLearningSessionEvidenceSchema>;

/** Extended active local_ai block — legacy EPIC-08 fields + EPIC-09 evidence. */
export const localAiActiveSessionSchema = z.object({
  enabled: z.literal(true),
  available: z.literal(true),
  strategy: z.literal("local_ai"),
  usedFallback: z.literal(false),
  controllerVersion: z.string().min(1).optional(),
  trainingSteps: z.number().int().nonnegative(),
  policyVersion: z.number().int().nonnegative(),
  experiencesSubmitted: z.number().int().nonnegative(),
  trainUpdateStatus: z.enum(["accepted", "accepted_stub", "skipped", "failed"]),
  controller: localAiControllerSessionEvidenceSchema.optional(),
  learning: localAiLearningSessionEvidenceSchema.optional(),
  safetyGuard: localAiSafetyGuardEvidenceSchema.optional(),
});

export type LocalAiActiveSessionEvidence = z.infer<typeof localAiActiveSessionSchema>;

export const localAiFallbackSessionSchema = z.object({
  enabled: z.literal(true),
  available: z.literal(false),
  reason: z.literal("unavailable"),
  usedFallback: z.literal(true),
  strategy: z.literal("heuristic"),
  learning: localAiLearningSessionEvidenceSchema.optional(),
});

export type LocalAiFallbackSessionEvidence = z.infer<typeof localAiFallbackSessionSchema>;

export function mapTrainStatusToUpdateApplied(
  trainResult: Pick<LocalAiTrainUpdateResult, "status" | "updateApplied">,
): boolean {
  if (trainResult.updateApplied !== undefined) {
    return trainResult.updateApplied;
  }

  return trainResult.status === "accepted" || trainResult.status === "accepted_stub";
}

export function buildLocalAiActiveSessionEvidence(params: {
  controllerVersion: string;
  activePolicyHeadId: "motor_duration_v1";
  policyVersionBefore: number;
  checkpointIdBefore: string;
  experiencesSubmitted: number;
  trainResult?: LocalAiTrainUpdateResult;
  trainCalled: boolean;
  trainFailed?: boolean;
  safetyGuard?: z.infer<typeof localAiSafetyGuardEvidenceSchema>;
}): LocalAiActiveSessionEvidence {
  const trainResult = params.trainResult;
  const experienceCount = trainResult?.experienceCount ?? params.experiencesSubmitted;

  const policyVersionAfter = trainResult?.policyVersionAfter ?? params.policyVersionBefore;
  const checkpointIdAfter = trainResult?.checkpointIdAfter ?? params.checkpointIdBefore;

  const updateApplied =
    trainResult !== undefined ? mapTrainStatusToUpdateApplied(trainResult) : false;

  const trainUpdateStatus: LocalAiActiveSessionEvidence["trainUpdateStatus"] =
    params.trainFailed === true
      ? "failed"
      : !params.trainCalled
        ? "skipped"
        : trainResult?.status === "skipped"
          ? "skipped"
          : updateApplied
            ? trainResult?.status === "accepted_stub"
              ? "accepted_stub"
              : "accepted"
            : "skipped";

  const learning: LocalAiLearningSessionEvidence = {
    trainCalled: params.trainCalled,
    updateApplied,
    experienceCount,
    ...(trainResult?.rewardMean !== undefined ? { rewardMean: trainResult.rewardMean } : {}),
    ...(trainResult?.lossValue !== undefined ? { lossValue: trainResult.lossValue } : {}),
    skippedReason:
      params.trainFailed === true
        ? "train_request_failed"
        : (trainResult?.skippedReason ?? (params.trainCalled ? null : "no_experiences")),
  };

  return localAiActiveSessionSchema.parse({
    enabled: true,
    available: true,
    strategy: "local_ai",
    usedFallback: false,
    controllerVersion: params.controllerVersion,
    trainingSteps: trainResult?.trainingSteps ?? 0,
    policyVersion: trainResult?.policyVersion ?? policyVersionAfter,
    experiencesSubmitted: params.experiencesSubmitted,
    trainUpdateStatus,
    controller: localAiControllerSessionEvidenceSchema.parse({
      controllerVersion: params.controllerVersion,
      activePolicyHeadId: params.activePolicyHeadId,
      policyVersionBefore: trainResult?.policyVersionBefore ?? params.policyVersionBefore,
      policyVersionAfter,
      checkpointIdBefore: trainResult?.checkpointIdBefore ?? params.checkpointIdBefore,
      checkpointIdAfter,
    }),
    learning,
    ...(params.safetyGuard !== undefined ? { safetyGuard: params.safetyGuard } : {}),
  });
}

export function buildLocalAiFallbackSessionEvidence(): LocalAiFallbackSessionEvidence {
  return localAiFallbackSessionSchema.parse({
    enabled: true,
    available: false,
    reason: "unavailable",
    usedFallback: true,
    strategy: "heuristic",
    learning: {
      trainCalled: false,
      updateApplied: false,
      experienceCount: 0,
      skippedReason: "controller_unavailable",
    },
  });
}

export { buildCheckpointId };
