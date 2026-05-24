import type { TrainingRun } from "../schemas/run.js";
import type { ControllerLearningSummary } from "./schemas.js";
import { controllerLearningSummarySchema } from "./schemas.js";

/** Build compact learning summary from a completed training run. */
export function buildControllerLearningSummary(run: TrainingRun): ControllerLearningSummary {
  return controllerLearningSummarySchema.parse({
    runId: run.runId,
    runIndex: run.runIndex,
    missionStatus: run.missionStatus,
    targetDistanceMeters: run.metrics.targetDistanceMeters,
    actualDistanceMeters: run.metrics.actualDistanceMeters,
    absoluteDistanceErrorMeters: run.metrics.absoluteDistanceErrorMeters,
    distanceDeviation: run.metrics.distanceDeviation,
    durationMs: run.metrics.durationMs,
    batteryUsedWh: run.metrics.batteryUsedWh,
    telemetrySummary: run.telemetrySummary,
  });
}
