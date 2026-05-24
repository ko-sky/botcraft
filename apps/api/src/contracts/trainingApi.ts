import { missionIntentSchema, type MissionIntent } from "@modubot/domain";
import { moduleScriptSchema, type ModuleScript } from "@modubot/dsl";
import {
  bestRunSelectionSchema,
  trainingLoopStopReasonSchema,
  trainingRunSchema,
  trainingSessionStatusSchema,
  type BestRunSelection,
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

export const trainingRunRequestSchema = z.object({
  missionText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
  maxRuns: z.number().int().min(TRAINING_MAX_RUNS_MIN).max(TRAINING_MAX_RUNS_MAX).optional(),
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
  strategy: compileStrategySchema,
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
  loopResult: {
    session: {
      runs: TrainingRun[];
      bestRun: BestRunSelection | null;
      status: z.infer<typeof trainingSessionStatusSchema>;
    };
    bestScript: ModuleScript | null;
    stopReason: z.infer<typeof trainingLoopStopReasonSchema>;
    stopMessage: string;
  };
  prettyScript: string;
  compileNotes: z.infer<typeof compilerNoteSchema>[];
  strategy: z.infer<typeof compileStrategySchema>;
  robotId?: typeof PRODUCT_DEFAULT_ROBOT_ID;
}): TrainingRunResponseData {
  const { runs, bestRun } = params.loopResult.session;
  const initialRun = runs[0]!;
  const bestRecord =
    bestRun === null ? initialRun : (runs.find((run) => run.runId === bestRun.runId) ?? initialRun);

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
  });
}

export function wrapTrainingRunSuccess(
  data: TrainingRunResponseData,
  requestId: string = createProductRequestId(),
): TrainingRunSuccessResponse {
  return buildProductSuccess(requestId, data);
}
