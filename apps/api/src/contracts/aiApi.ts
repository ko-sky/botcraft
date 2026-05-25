import { missionIntentSchema, targetPointSchema } from "@modubot/domain";
import { moduleScriptSchema } from "@modubot/dsl";
import { instructionPatchSchema, trainingRunSchema, type TrainingRun } from "@modubot/training";
import { z } from "zod";

import { buildProductSuccess, type ProductSuccessResponse } from "./productErrors.js";
import {
  compileStrategySchema,
  compilerNoteSchema,
  PRODUCT_DEFAULT_ROBOT_ID,
  resolveProductRobotId,
} from "./productApi.js";
import {
  buildTrainingRunResponseData,
  resolveTrainingMaxRuns,
  trainingRunResponseDataSchema,
  type TrainingRunResponseData,
} from "./trainingApi.js";

/** 2D target point — aligned with @modubot/domain TargetPoint (label optional in domain). */
export const aiTargetPointSchema = targetPointSchema.pick({ x: true, y: true });

export type AiTargetPoint = z.infer<typeof aiTargetPointSchema>;

export const AI_API_ROUTES = {
  aiRun: {
    method: "POST" as const,
    path: "/ai/run",
  },
  aiTrain: {
    method: "POST" as const,
    path: "/ai/train",
  },
  aiTrainStart: {
    method: "POST" as const,
    path: "/ai/train/start",
  },
  aiTrainSession: {
    method: "GET" as const,
    path: "/ai/train/sessions/:sessionId",
  },
  aiTrainSessionStop: {
    method: "POST" as const,
    path: "/ai/train/sessions/:sessionId/stop",
  },
  aiLearningReset: {
    method: "POST" as const,
    path: "/ai/learning/reset",
  },
} as const;

export const aiRunRequestSchema = z.object({
  missionText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
  /** Reserved for EPIC-10 Stream E — domain model ready (Stream D). */
  targetPoint: aiTargetPointSchema.optional(),
  includeTelemetry: z.boolean().optional(),
});

export type AiRunRequest = z.infer<typeof aiRunRequestSchema>;

export const aiTrainRequestSchema = z.object({
  missionText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
  maxRuns: z.number().int().min(2).max(300).optional(),
  targetPoint: aiTargetPointSchema.optional(),
  stopOnSuccess: z.boolean().optional().default(true),
});

export type AiTrainRequest = z.infer<typeof aiTrainRequestSchema>;

export const aiPolicyMetadataSchema = z.object({
  policyVersion: z.number().int().nonnegative(),
  checkpointId: z.string().min(1).optional(),
  controllerVersion: z.string().min(1).optional(),
  activePolicyHeadId: z.string().min(1).optional(),
});

export type AiPolicyMetadata = z.infer<typeof aiPolicyMetadataSchema>;

export const aiLearningModeSchema = z.enum(["inference", "learning"]);

export const aiRunLearningEvidenceSchema = z.object({
  mode: z.literal("inference"),
  trainUpdateApplied: z.literal(false),
  trainCalled: z.literal(false),
  experiencesSubmitted: z.literal(0),
});

export const aiSafetyRecoverySchema = z.object({
  applied: z.boolean(),
  label: z.string().min(1).optional(),
});

export const aiRunResponseDataSchema = z.object({
  mode: z.literal("inference"),
  sourceText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID),
  intent: missionIntentSchema,
  compile: z.object({
    initialScript: moduleScriptSchema,
    prettyScript: z.string().min(1),
    compileNotes: z.array(compilerNoteSchema),
    strategy: compileStrategySchema,
  }),
  policy: z.object({
    before: aiPolicyMetadataSchema,
    after: aiPolicyMetadataSchema,
    trainUpdateApplied: z.literal(false),
  }),
  attempt: trainingRunSchema,
  executionScript: moduleScriptSchema,
  instructionPatch: instructionPatchSchema.nullable(),
  safetyRecovery: aiSafetyRecoverySchema,
  learning: aiRunLearningEvidenceSchema,
});

export type AiRunResponseData = z.infer<typeof aiRunResponseDataSchema>;

export const aiTrainResponseDataSchema = trainingRunResponseDataSchema.extend({
  mode: z.literal("learning"),
  policy: z.object({
    before: aiPolicyMetadataSchema,
    after: aiPolicyMetadataSchema,
    trainUpdateApplied: z.boolean(),
  }),
});

export type AiTrainResponseData = z.infer<typeof aiTrainResponseDataSchema>;

export type AiRunSuccessResponse = ProductSuccessResponse<AiRunResponseData>;
export type AiTrainSuccessResponse = ProductSuccessResponse<AiTrainResponseData>;

export function parseAiRunRequest(value: unknown): AiRunRequest {
  return aiRunRequestSchema.parse(value);
}

export function parseAiTrainRequest(value: unknown): AiTrainRequest {
  return aiTrainRequestSchema.parse(value);
}

export function resolveAiTrainMaxRuns(maxRuns: number | undefined): number {
  return resolveTrainingMaxRuns(maxRuns);
}

export function buildAiRunResponseData(params: {
  sourceText: string;
  intent: z.infer<typeof missionIntentSchema>;
  initialScript: z.infer<typeof moduleScriptSchema>;
  executionScript: z.infer<typeof moduleScriptSchema>;
  prettyScript: string;
  compileNotes: z.infer<typeof compilerNoteSchema>[];
  strategy: z.infer<typeof compileStrategySchema>;
  attempt: TrainingRun;
  policyBefore: AiPolicyMetadata;
  policyAfter: AiPolicyMetadata;
  instructionPatch: z.infer<typeof instructionPatchSchema> | null;
  safetyRecovery: z.infer<typeof aiSafetyRecoverySchema>;
  robotId?: typeof PRODUCT_DEFAULT_ROBOT_ID;
}): AiRunResponseData {
  return aiRunResponseDataSchema.parse({
    mode: "inference",
    sourceText: params.sourceText,
    robotId: resolveProductRobotId(params.robotId),
    intent: params.intent,
    compile: {
      initialScript: params.initialScript,
      prettyScript: params.prettyScript,
      compileNotes: params.compileNotes,
      strategy: params.strategy,
    },
    policy: {
      before: params.policyBefore,
      after: params.policyAfter,
      trainUpdateApplied: false,
    },
    attempt: params.attempt,
    executionScript: params.executionScript,
    instructionPatch: params.instructionPatch,
    safetyRecovery: params.safetyRecovery,
    learning: {
      mode: "inference",
      trainUpdateApplied: false,
      trainCalled: false,
      experiencesSubmitted: 0,
    },
  });
}

export function buildAiTrainResponseData(params: {
  training: TrainingRunResponseData;
  policyBefore: AiPolicyMetadata;
  policyAfter: AiPolicyMetadata;
  trainUpdateApplied: boolean;
}): AiTrainResponseData {
  return aiTrainResponseDataSchema.parse({
    ...params.training,
    mode: "learning",
    policy: {
      before: params.policyBefore,
      after: params.policyAfter,
      trainUpdateApplied: params.trainUpdateApplied,
    },
  });
}

export function wrapAiRunSuccess(data: AiRunResponseData, requestId: string): AiRunSuccessResponse {
  return buildProductSuccess(requestId, data);
}

export function wrapAiTrainSuccess(
  data: AiTrainResponseData,
  requestId: string,
): AiTrainSuccessResponse {
  return buildProductSuccess(requestId, data);
}

export const aiLearningResetResponseDataSchema = z.object({
  message: z.string().min(1),
  policyBefore: aiPolicyMetadataSchema,
  policyAfter: aiPolicyMetadataSchema,
  checkpointArchived: z.boolean(),
  archivePath: z.string().min(1).optional(),
  experienceLogEntryCount: z.number().int().nonnegative(),
});

export type AiLearningResetResponseData = z.infer<typeof aiLearningResetResponseDataSchema>;

export type AiLearningResetSuccessResponse = ProductSuccessResponse<AiLearningResetResponseData>;

export function buildAiLearningResetResponseData(
  params: AiLearningResetResponseData,
): AiLearningResetResponseData {
  return aiLearningResetResponseDataSchema.parse(params);
}

export function wrapAiLearningResetSuccess(
  data: AiLearningResetResponseData,
  requestId: string,
): AiLearningResetSuccessResponse {
  return buildProductSuccess(requestId, data);
}

/** Re-export training builder for aiTrain handler. */
export { buildTrainingRunResponseData };
