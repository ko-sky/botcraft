import { missionIntentSchema, type MissionIntent } from "@modubot/domain";
import { moduleScriptSchema, type ModuleScript } from "@modubot/dsl";
import {
  bestRunSelectionSchema,
  buildTrainingCompatibilityView,
  instructionPatchSchema,
  instructionPatchSourceSchema,
  instructionSessionViewSchema,
  trainingLoopStopReasonSchema,
  trainingRunSchema,
  trainingSessionStatusSchema,
  type BestRunSelection,
  type LocalAiCompatibility as TrainingLocalAiCompatibility,
  type TrainingLoopResult,
  type TrainingRun,
} from "@modubot/training";
import { z } from "zod";

import {
  buildProductSuccess,
  createProductRequestId,
  type ProductSuccessResponse,
} from "./productErrors.js";
import {
  compileStrategySchema,
  compilerNoteSchema,
  PRODUCT_DEFAULT_ROBOT_ID,
  resolveProductRobotId,
} from "./productApi.js";

/** Allowed bounds for client-provided `maxRuns`. */
export const TRAINING_MAX_RUNS_MIN = 2;
export const TRAINING_MAX_RUNS_MAX = 10;
export const TRAINING_MAX_RUNS_DEFAULT = 5;

export const TRAINING_API_ROUTES = {
  trainingRun: {
    method: "POST" as const,
    path: "/training/run",
  },
} as const;

export const TRAINING_STRATEGY_IDS = ["heuristic", "local_ai"] as const;

export const trainingRunRequestSchema = z.object({
  missionText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
  maxRuns: z.number().int().min(TRAINING_MAX_RUNS_MIN).max(TRAINING_MAX_RUNS_MAX).optional(),
  /** Patch strategy — defaults to EPIC-07 heuristic. */
  trainingStrategy: z.enum(TRAINING_STRATEGY_IDS).optional().default("heuristic"),
  /** When local_ai is unavailable, fall back to heuristic instead of failing. */
  fallbackToHeuristic: z.boolean().optional().default(false),
});

export type TrainingRunRequest = z.infer<typeof trainingRunRequestSchema>;

export const trainingImprovementSummarySchema = z.object({
  initialAbsoluteErrorMeters: z.number().nonnegative(),
  bestAbsoluteErrorMeters: z.number().nonnegative(),
  errorReductionMeters: z.number(),
  reachedTarget: z.boolean(),
  runCount: z.number().int().positive(),
});

export type TrainingImprovementSummary = z.infer<typeof trainingImprovementSummarySchema>;

/** Patch strategy metadata — distinct from compile `strategy` on the same response. */
export const trainingPatchStrategySchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
  patchSource: instructionPatchSourceSchema,
});

export type TrainingPatchStrategy = z.infer<typeof trainingPatchStrategySchema>;

/** Placeholder when heuristic is used — local AI not requested. */
export const localAiDisabledSchema = z.object({
  enabled: z.literal(false),
  available: z.literal(false),
  reason: z.enum(["not_implemented", "not_configured"]),
});

/** Active local AI session metadata — additive over heuristic fields. */
export const localAiActiveSchema = z.object({
  enabled: z.literal(true),
  available: z.literal(true),
  controllerVersion: z.string().min(1).optional(),
  trainingSteps: z.number().int().nonnegative(),
  policyVersion: z.number().int().nonnegative(),
  experiencesSubmitted: z.number().int().nonnegative(),
  trainUpdateStatus: z.enum(["accepted", "accepted_stub", "skipped", "failed"]),
});

/** Explicit fallback to heuristic when controller was unavailable. */
export const localAiFallbackSchema = z.object({
  enabled: z.literal(true),
  available: z.literal(false),
  reason: z.literal("unavailable"),
  usedFallback: z.literal(true),
});

export const localAiCompatibilitySchema = z.union([
  localAiDisabledSchema,
  localAiActiveSchema,
  localAiFallbackSchema,
]);

export type LocalAiCompatibility = z.infer<typeof localAiCompatibilitySchema>;

export const trainingRunResponseDataSchema = z.object({
  sessionId: z.string().min(1),
  sourceText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID),
  intent: missionIntentSchema,
  initialScript: moduleScriptSchema,
  initialRun: trainingRunSchema,
  runs: z.array(trainingRunSchema).min(1),
  bestRun: bestRunSelectionSchema.nullable(),
  bestScript: moduleScriptSchema.nullable(),
  finalStatus: trainingSessionStatusSchema,
  stopReason: trainingLoopStopReasonSchema,
  stopMessage: z.string().min(1),
  improvementSummary: trainingImprovementSummarySchema,
  targetDistanceMeters: z.number().positive(),
  initialActualDistanceMeters: z.number().nonnegative(),
  bestActualDistanceMeters: z.number().nonnegative(),
  bestErrorMeters: z.number(),
  prettyScript: z.string().min(1),
  compileNotes: z.array(compilerNoteSchema),
  /** Compiler strategy used for the initial script (EPIC-06). */
  strategy: compileStrategySchema,
  /** Patch strategy used during training (Stream E — heuristic default). */
  trainingStrategy: trainingPatchStrategySchema,
  /** Instruction-oriented session view — additive alias over runs/bestScript. */
  instructionView: instructionSessionViewSchema,
  /** Patches applied between simulation runs. */
  appliedInstructionPatches: z.array(instructionPatchSchema),
  /** Last successful instruction patch, if any. */
  lastInstructionPatch: instructionPatchSchema.nullable(),
  /** EPIC-08 local AI session metadata — heuristic default returns disabled placeholder. */
  localAi: localAiCompatibilitySchema,
});

export type TrainingRunResponseData = z.infer<typeof trainingRunResponseDataSchema>;

export type TrainingRunSuccessResponse = ProductSuccessResponse<TrainingRunResponseData>;

export function parseTrainingRunRequest(value: unknown): TrainingRunRequest {
  return trainingRunRequestSchema.parse(value);
}

export function resolveTrainingMaxRuns(maxRuns: number | undefined): number {
  return maxRuns ?? TRAINING_MAX_RUNS_DEFAULT;
}

export function buildTrainingImprovementSummary(params: {
  runs: readonly TrainingRun[];
  bestRun: BestRunSelection | null;
}): TrainingImprovementSummary {
  const initialRun = params.runs[0]!;
  const bestRecord =
    params.bestRun === null
      ? initialRun
      : (params.runs.find((run) => run.runId === params.bestRun!.runId) ?? initialRun);

  return trainingImprovementSummarySchema.parse({
    initialAbsoluteErrorMeters: initialRun.metrics.absoluteDistanceErrorMeters,
    bestAbsoluteErrorMeters: bestRecord.metrics.absoluteDistanceErrorMeters,
    errorReductionMeters:
      initialRun.metrics.absoluteDistanceErrorMeters -
      bestRecord.metrics.absoluteDistanceErrorMeters,
    reachedTarget: bestRecord.missionStatus === "success",
    runCount: params.runs.length,
  });
}

export function buildTrainingRunResponseData(params: {
  sessionId: string;
  sourceText: string;
  intent: MissionIntent;
  initialScript: ModuleScript;
  loopResult: TrainingLoopResult;
  prettyScript: string;
  compileNotes: z.infer<typeof compilerNoteSchema>[];
  strategy: z.infer<typeof compileStrategySchema>;
  robotId?: typeof PRODUCT_DEFAULT_ROBOT_ID;
  localAi?: TrainingLocalAiCompatibility;
}): TrainingRunResponseData {
  const { runs, bestRun } = params.loopResult.session;
  const initialRun = runs[0]!;
  const bestRecord =
    bestRun === null ? initialRun : (runs.find((run) => run.runId === bestRun.runId) ?? initialRun);

  const compatibility = buildTrainingCompatibilityView(params.loopResult, {
    ...(params.localAi !== undefined ? { localAi: params.localAi } : {}),
  });

  return trainingRunResponseDataSchema.parse({
    sessionId: params.sessionId,
    sourceText: params.sourceText,
    robotId: resolveProductRobotId(params.robotId),
    intent: params.intent,
    initialScript: params.initialScript,
    initialRun,
    runs,
    bestRun,
    bestScript: params.loopResult.bestScript,
    finalStatus: params.loopResult.session.status,
    stopReason: params.loopResult.stopReason,
    stopMessage: params.loopResult.stopMessage,
    improvementSummary: buildTrainingImprovementSummary({ runs, bestRun }),
    targetDistanceMeters: params.intent.distanceMeters,
    initialActualDistanceMeters: initialRun.metrics.actualDistanceMeters,
    bestActualDistanceMeters: bestRecord.metrics.actualDistanceMeters,
    bestErrorMeters: bestRecord.metrics.errorMeters,
    prettyScript: params.prettyScript,
    compileNotes: params.compileNotes,
    strategy: params.strategy,
    trainingStrategy: {
      id: compatibility.trainingStrategy.strategyId,
      description: compatibility.trainingStrategy.description,
      patchSource: compatibility.trainingStrategy.patchSource,
    },
    instructionView: compatibility.instructionView,
    appliedInstructionPatches: compatibility.appliedInstructionPatches,
    lastInstructionPatch: compatibility.lastInstructionPatch,
    localAi: compatibility.localAi,
  });
}

export function wrapTrainingRunSuccess(
  data: TrainingRunResponseData,
  requestId: string = createProductRequestId(),
): TrainingRunSuccessResponse {
  return buildProductSuccess(requestId, data);
}
