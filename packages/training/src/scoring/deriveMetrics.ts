import type { MissionIntent, SimulationResult } from "@modubot/domain";
import { computeReachPointAttemptMetrics, isReachPointMissionIntent } from "@modubot/domain";

import type { DistanceDeviation, TrainingMetrics } from "../schemas/metrics.js";
import { trainingMetricsSchema } from "../schemas/metrics.js";
import {
  PATCH_MIN_ALONG_TRACK_METERS,
  REACH_POINT_HEADING_ERROR_THRESHOLD_RAD,
} from "../patching/reachPointPatchConstants.js";

export function resolveDistanceDeviation(params: {
  missionStatus: SimulationResult["status"];
  errorMeters: number;
  distanceToTargetMeters?: number;
}): DistanceDeviation {
  if (params.missionStatus === "success") {
    return "on_target";
  }

  if (params.distanceToTargetMeters !== undefined) {
    return "overshoot";
  }

  return params.errorMeters < 0 ? "undershoot" : "overshoot";
}

export function resolveReachPointDistanceDeviation(params: {
  missionStatus: SimulationResult["status"];
  attempt: ReturnType<typeof computeReachPointAttemptMetrics>;
}): DistanceDeviation {
  if (params.missionStatus === "success" || params.attempt.targetReached) {
    return "on_target";
  }

  const headingAcceptable =
    Math.abs(params.attempt.headingErrorRad) <= REACH_POINT_HEADING_ERROR_THRESHOLD_RAD;

  if (!headingAcceptable) {
    return "undershoot";
  }

  const alongTrack = Math.max(
    params.attempt.alongTrackProgressMeters,
    PATCH_MIN_ALONG_TRACK_METERS,
  );

  if (alongTrack < params.attempt.plannedDriveDistanceMeters - params.attempt.successRadiusMeters) {
    return "undershoot";
  }

  if (alongTrack > params.attempt.plannedDriveDistanceMeters + params.attempt.successRadiusMeters) {
    return "overshoot";
  }

  return "undershoot";
}

/** Derives physical training metrics from a simulation result and mission targets. */
export function deriveTrainingMetrics(params: {
  result: SimulationResult;
  targetDistanceMeters: number;
  toleranceMeters: number;
  reason?: string | null;
  missionIntent?: MissionIntent;
}): TrainingMetrics {
  const reachPointIntent =
    params.missionIntent !== undefined && isReachPointMissionIntent(params.missionIntent)
      ? params.missionIntent
      : null;

  const reachPointAttempt =
    reachPointIntent !== null && params.result.finalPose !== undefined
      ? computeReachPointAttemptMetrics(reachPointIntent, params.result)
      : null;

  const reachPointDistance =
    reachPointAttempt?.finalDistanceToTargetMeters ?? params.result.distanceToTargetMeters;
  const absoluteDistanceErrorMeters = reachPointDistance ?? Math.abs(params.result.errorMeters);

  const distanceDeviation =
    reachPointAttempt !== null
      ? resolveReachPointDistanceDeviation({
          missionStatus: params.result.status,
          attempt: reachPointAttempt,
        })
      : resolveDistanceDeviation({
          missionStatus: params.result.status,
          errorMeters: params.result.errorMeters,
          ...(reachPointDistance !== undefined
            ? { distanceToTargetMeters: reachPointDistance }
            : {}),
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
    ...(reachPointDistance !== undefined ? { distanceToTargetMeters: reachPointDistance } : {}),
    ...(params.result.finalPose !== undefined
      ? { finalPosition: { x: params.result.finalPose.x, y: params.result.finalPose.y } }
      : {}),
    ...(reachPointAttempt !== null ? { reachPoint: reachPointAttempt } : {}),
  });
}
