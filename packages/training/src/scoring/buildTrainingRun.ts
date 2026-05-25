import type { MissionIntent } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";
import type { SimulationResult } from "@modubot/domain";

import type { TrainingRun } from "../schemas/run.js";
import { trainingRunSchema } from "../schemas/run.js";
import { computeTrainingScore } from "./computeScore.js";
import { deriveTrainingMetrics } from "./deriveMetrics.js";
import { buildTrainingTelemetrySummaryFromResult } from "./telemetrySummary.js";

/** Builds a completed {@link TrainingRun} from an executed simulation (no loop, no mutation). */
export function buildTrainingRun(params: {
  runId: string;
  runIndex: number;
  scriptVersion: string;
  script: ModuleScript;
  result: SimulationResult;
  targetDistanceMeters: number;
  toleranceMeters: number;
  reason?: string | null;
  missionIntent?: MissionIntent;
}): TrainingRun {
  const metrics = deriveTrainingMetrics({
    result: params.result,
    targetDistanceMeters: params.targetDistanceMeters,
    toleranceMeters: params.toleranceMeters,
    ...(params.reason !== undefined ? { reason: params.reason } : {}),
    ...(params.missionIntent !== undefined ? { missionIntent: params.missionIntent } : {}),
  });
  const score = computeTrainingScore(metrics);

  return trainingRunSchema.parse({
    runId: params.runId,
    runIndex: params.runIndex,
    scriptVersion: params.scriptVersion,
    script: params.script,
    status: "completed",
    metrics,
    score,
    missionStatus: params.result.status,
    reason: params.reason ?? metrics.reason,
    telemetrySummary: buildTrainingTelemetrySummaryFromResult(params.result),
  });
}
