import type { SimulationResult, TelemetryPoint } from "@modubot/domain";

import type { TrainingTelemetrySummary } from "../schemas/telemetrySummary.js";

export function buildTrainingTelemetrySummary(
  telemetry: readonly TelemetryPoint[],
): TrainingTelemetrySummary {
  const lastPoint = telemetry.at(-1);

  if (lastPoint === undefined) {
    return {
      sampleCount: 0,
      durationMs: 0,
      finalDistanceMeters: 0,
      finalVelocityMps: 0,
      finalBatteryRemainingWh: 0,
    };
  }

  return {
    sampleCount: telemetry.length,
    durationMs: lastPoint.timeMs,
    finalDistanceMeters: lastPoint.distanceTravelledMeters,
    finalVelocityMps: lastPoint.velocityMps,
    finalBatteryRemainingWh: lastPoint.batteryRemainingWh,
  };
}

export function buildTrainingTelemetrySummaryFromResult(
  result: SimulationResult,
): TrainingTelemetrySummary {
  return buildTrainingTelemetrySummary(result.telemetry);
}
