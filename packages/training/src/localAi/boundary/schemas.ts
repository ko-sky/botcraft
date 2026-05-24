import { driveDistanceMissionIntentSchema, robotDefinitionSchema } from "@modubot/domain";
import { z } from "zod";

import {
  instructionCandidateSchema,
  instructionPatchSchema,
  instructionSessionViewSchema,
} from "../../instruction/schemas.js";
import { instructionPatchChangeSchema } from "../../schemas/instructionPatchView.js";
import { trainingMetricsSchema } from "../../schemas/metrics.js";
import { trainingScoreSchema } from "../../schemas/score.js";
import { trainingTelemetrySummarySchema } from "../../schemas/telemetrySummary.js";
import { LOCAL_AI_POLICY_HEAD_IDS } from "../constants.js";

export const localAiPolicyHeadIdSchema = z.enum(LOCAL_AI_POLICY_HEAD_IDS);

export type LocalAiPolicyHeadId = z.infer<typeof localAiPolicyHeadIdSchema>;

/** Module capability snapshot sent to the controller — patchable fields per installed module. */
export const localAiModuleCapabilityRefSchema = z.object({
  moduleId: z.string().min(1),
  moduleType: z.string().min(1),
  patchableFields: z.array(z.string().min(1)).min(1),
});

export type LocalAiModuleCapabilityRef = z.infer<typeof localAiModuleCapabilityRefSchema>;

/** Optional closed-loop observation hook — empty in open-loop MVP. */
export const localAiObservationRefSchema = z.object({
  moduleId: z.string().min(1),
  observationType: z.string().min(1),
  payload: z.record(z.unknown()).optional(),
});

export type LocalAiObservationRef = z.infer<typeof localAiObservationRefSchema>;

export const localAiLatestRunContextSchema = z.object({
  runId: z.string().min(1),
  runIndex: z.number().int().nonnegative(),
  metrics: trainingMetricsSchema,
  score: trainingScoreSchema,
  telemetrySummary: trainingTelemetrySummarySchema,
});

export type LocalAiLatestRunContext = z.infer<typeof localAiLatestRunContextSchema>;

/**
 * Trusted input context assembled by the backend before calling the local AI controller.
 * The controller receives this snapshot — it never pulls runtime state directly.
 */
export const localAiControllerContextSchema = z.object({
  sessionId: z.string().min(1),
  sourceText: z.string().min(1),
  robot: robotDefinitionSchema,
  mission: driveDistanceMissionIntentSchema,
  currentCandidate: instructionCandidateSchema,
  instructionSession: instructionSessionViewSchema,
  appliedPatches: z.array(instructionPatchSchema),
  latestRun: localAiLatestRunContextSchema,
  patchSequence: z.number().int().nonnegative(),
  activePolicyHead: localAiPolicyHeadIdSchema,
  moduleCapabilities: z.array(localAiModuleCapabilityRefSchema).min(1),
  observations: z.array(localAiObservationRefSchema).optional(),
});

export type LocalAiControllerContext = z.infer<typeof localAiControllerContextSchema>;

export const localAiProposalOutcomeSchema = z.enum(["proposal", "no_proposal", "error"]);

export type LocalAiProposalOutcome = z.infer<typeof localAiProposalOutcomeSchema>;

/**
 * Untrusted proposal returned by the local AI controller service.
 * Strict shape — no executable script fields. Backend validates before apply.
 */
export const localAiControllerProposalSchema = z
  .object({
    outcome: localAiProposalOutcomeSchema,
    policyHeadId: localAiPolicyHeadIdSchema,
    patchSource: z.literal("ai_controller"),
    strategyId: z.string().min(1),
    confidence: z.number().min(0).max(1),
    rationale: z.string().min(1),
    changes: z.array(instructionPatchChangeSchema),
    controllerVersion: z.string().min(1).optional(),
    requestId: z.string().min(1).optional(),
  })
  .strict();

export type LocalAiControllerProposal = z.infer<typeof localAiControllerProposalSchema>;

export const localAiProposalRejectionCodeSchema = z.enum([
  "schema_invalid",
  "forbidden_field",
  "unknown_module",
  "module_not_patchable",
  "field_not_allowed_for_module",
  "value_out_of_bounds",
  "empty_proposal_with_changes",
  "non_empty_proposal_without_changes",
  "policy_head_mismatch",
  "no_matching_command",
  "previous_value_mismatch",
  "patch_source_mismatch",
]);

export type LocalAiProposalRejectionCode = z.infer<typeof localAiProposalRejectionCodeSchema>;

export const localAiProposalRejectionSchema = z.object({
  accepted: z.literal(false),
  code: localAiProposalRejectionCodeSchema,
  message: z.string().min(1),
  details: z.array(z.string()).optional(),
});

export type LocalAiProposalRejection = z.infer<typeof localAiProposalRejectionSchema>;

export const localAiProposalAcceptanceSchema = z.object({
  accepted: z.literal(true),
  proposal: localAiControllerProposalSchema,
});

export type LocalAiProposalAcceptance = z.infer<typeof localAiProposalAcceptanceSchema>;

export const localAiProposalValidationResultSchema = z.discriminatedUnion("accepted", [
  localAiProposalAcceptanceSchema,
  localAiProposalRejectionSchema,
]);

export type LocalAiProposalValidationResult = z.infer<typeof localAiProposalValidationResultSchema>;

export const localAiControllerFailureReasonSchema = z.enum([
  "service_unavailable",
  "request_timeout",
  "invalid_response",
  "proposal_rejected",
  "not_configured",
  "not_implemented",
]);

export type LocalAiControllerFailureReason = z.infer<typeof localAiControllerFailureReasonSchema>;

/** How the training loop should behave when the controller fails (Stream B+ wiring). */
export const localAiFallbackBehaviorSchema = z.enum(["skip_patch", "no_op"]);

export type LocalAiFallbackBehavior = z.infer<typeof localAiFallbackBehaviorSchema>;

export const localAiControllerFailureSchema = z.object({
  reason: localAiControllerFailureReasonSchema,
  message: z.string().min(1),
  fallback: localAiFallbackBehaviorSchema,
  rejection: localAiProposalRejectionSchema.optional(),
});

export type LocalAiControllerFailure = z.infer<typeof localAiControllerFailureSchema>;

export function parseLocalAiControllerContext(value: unknown): LocalAiControllerContext {
  return localAiControllerContextSchema.parse(value);
}

export function parseLocalAiControllerProposal(value: unknown): LocalAiControllerProposal {
  return localAiControllerProposalSchema.parse(value);
}
