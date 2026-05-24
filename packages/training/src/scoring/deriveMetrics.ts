import type { SimulationResult } from "@modubot/domain";

import type { DistanceDeviation, TrainingMetrics } from "../schemas/metrics.js";
import { trainingMetricsSchema } from "../schemas/metrics.js";

export function resolveDistanceDeviation(params: {
  missionStatus: SimulationResult["status"];
  errorMeters: number;
}): DistanceDeviation {
  if (params.missionStatus === "success") {
    return "on_target";
  }

  return params.errorMeters < 0 ? "undershoot" : "overshoot";
}

/** Derives physical training metrics from a simulation result and mission targets. */
export function deriveTrainingMetrics(params: {
  result: SimulationResult;
  targetDistanceMeters: number;
  toleranceMeters: number;
  reason?: string | null;
}): TrainingMetrics {
  const absoluteDistanceErrorMeters = Math.abs(params.result.errorMeters);
  const distanceDeviation = resolveDistanceDeviation({
    missionStatus: params.result.status,
    errorMeters: params.result.errorMeters,
  });

  return trainingMetricsSchema.parse({
    missionStatus: params.result.status,
    targetDistanceMeters: params.targetDistanceMeters,
    toleranceMeters: params.toleranceMeters,
    actualDistanceMeters: params.result.actualDistanceMeters,
    errorMeters: params.result.errorMeters,
    absoluteDistanceErrorMeters,
    distanceDeviation,
    durationMs: params.result.durationMs,
    batteryUsedWh: params.result.batteryUsedWh,
    telemetrySampleCount: params.result.telemetry.length,
    reason: params.reason ?? null,
  });
}
