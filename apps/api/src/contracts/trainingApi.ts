import {
  computeReachPointPlan,
  isReachPointMissionIntent,
  missionIntentSchema,
  targetPointSchema,
} from "@modubot/domain";
import { moduleScriptSchema, type ModuleScript } from "@modubot/dsl";
import {
  bestRunSelectionSchema,
  buildTrainingCompatibilityView,
  computeBestKnownPreserved,
  computeLatestRunErrorDeltaMeters,
  formatImprovementHeadline,
  instructionPatchSchema,
  instructionPatchSourceSchema,
  instructionSessionViewSchema,
  localAiActiveSessionSchema,
  localAiFallbackSessionSchema,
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
export const TRAINING_MAX_RUNS_MAX = 300;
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
  targetPoint: targetPointSchema.pick({ x: true, y: true }).optional(),
  stopOnSuccess: z.boolean().optional().default(true),
  /** Patch strategy — defaults to EPIC-07 heuristic. */
  trainingStrategy: z.enum(TRAINING_STRATEGY_IDS).optional().default("heuristic"),
  /** When local_ai is unavailable, fall back to heuristic instead of failing. */
  fallbackToHeuristic: z.boolean().optional().default(false),
});

export type TrainingRunRequest = z.infer<typeof trainingRunRequestSchema>;

export const trainingImprovementSummarySchema = z.object({
  initialAbsoluteErrorMeters: z.number().nonnegative(),
  bestAbsoluteErrorMeters: z.number().nonnegative(),
  /** Best-known |error| reduction from initial run to selected best run. */
  errorReductionMeters: z.number(),
  reachedTarget: z.boolean(),
  runCount: z.number().int().positive(),
  /** Previous run |error| minus latest run |error|; negative means latest patch worsened. */
  latestRunErrorDeltaMeters: z.number().optional(),
  /** True when the last run is not the selected best known instruction. */
  bestKnownPreserved: z.boolean(),
  /** User-facing improvement narrative for UI. */
  improvementHeadline: z.string().min(1),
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

/** Active local AI session — EPIC-08 legacy fields + EPIC-09 learning evidence. */
export const localAiActiveSchema = localAiActiveSessionSchema;

/** Fallback when controller unavailable — heuristic run with learning evidence. */
export const localAiFallbackSchema = localAiFallbackSessionSchema;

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
  minImprovementMeters?: number;
}): TrainingImprovementSummary {
  const initialRun = params.runs[0]!;
  const lastRun = params.runs[params.runs.length - 1]!;
  const bestRecord =
    params.bestRun === null
      ? initialRun
      : (params.runs.find((run) => run.runId === params.bestRun!.runId) ?? initialRun);
  const errorReductionMeters =
    initialRun.metrics.absoluteDistanceErrorMeters - bestRecord.metrics.absoluteDistanceErrorMeters;
  const latestRunErrorDeltaMeters =
    params.runs.length >= 2
      ? computeLatestRunErrorDeltaMeters(
          params.runs[params.runs.length - 2]!.metrics.absoluteDistanceErrorMeters,
          lastRun.metrics.absoluteDistanceErrorMeters,
        )
      : undefined;
  const bestKnownPreserved = computeBestKnownPreserved({
    runs: params.runs,
    bestRun: params.bestRun,
  });
  const improvementHeadline = formatImprovementHeadline({
    errorReductionMeters,
    ...(latestRunErrorDeltaMeters !== undefined ? { latestRunErrorDeltaMeters } : {}),
    ...(params.minImprovementMeters !== undefined
      ? { minImprovementMeters: params.minImprovementMeters }
      : {}),
  });

  return trainingImprovementSummarySchema.parse({
    initialAbsoluteErrorMeters: initialRun.metrics.absoluteDistanceErrorMeters,
    bestAbsoluteErrorMeters: bestRecord.metrics.absoluteDistanceErrorMeters,
    errorReductionMeters,
    reachedTarget: bestRecord.missionStatus === "success",
    runCount: params.runs.length,
    ...(latestRunErrorDeltaMeters !== undefined ? { latestRunErrorDeltaMeters } : {}),
    bestKnownPreserved,
    improvementHeadline,
  });
}

export function buildTrainingRunResponseData(params: {
  sessionId: string;
  sourceText: string;
  intent: z.infer<typeof missionIntentSchema>;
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
    improvementSummary: buildTrainingImprovementSummary({
      runs,
      bestRun,
      minImprovementMeters: params.loopResult.session.config.minImprovementMeters,
    }),
    targetDistanceMeters: isReachPointMissionIntent(params.intent)
      ? computeReachPointPlan(params.intent).driveDistanceMeters
      : params.intent.distanceMeters,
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
