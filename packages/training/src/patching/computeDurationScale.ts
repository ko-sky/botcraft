import {
  PATCH_MAX_DURATION_SCALE,
  PATCH_MIN_DURATION_SCALE,
  PATCH_UNDERSHOOT_FALLBACK_INCREASE_PERCENT,
} from "./constants.js";
import type { DistanceDeviation } from "../schemas/metrics.js";
import type { TrainingMetrics } from "../schemas/metrics.js";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Computes a bounded duration scale factor from physical run metrics.
 * Returns `1` when no duration adjustment is required (mission on target).
 */
export function computeDurationPatchScale(metrics: TrainingMetrics): number {
  if (metrics.distanceDeviation === "on_target") {
    return 1;
  }

  const { actualDistanceMeters, targetDistanceMeters, distanceDeviation } = metrics;

  if (actualDistanceMeters <= 0) {
    if (distanceDeviation === "undershoot") {
      return clamp(
        1 + PATCH_UNDERSHOOT_FALLBACK_INCREASE_PERCENT / 100,
        1,
        PATCH_MAX_DURATION_SCALE,
      );
    }

    return PATCH_MIN_DURATION_SCALE;
  }

  const rawScale = targetDistanceMeters / actualDistanceMeters;

  if (distanceDeviation === "undershoot") {
    return clamp(rawScale, 1, PATCH_MAX_DURATION_SCALE);
  }

  return clamp(rawScale, PATCH_MIN_DURATION_SCALE, 1);
}

export function formatDurationPatchReason(
  distanceDeviation: DistanceDeviation,
  scaleFactor: number,
): string {
  if (distanceDeviation === "on_target" || scaleFactor === 1) {
    return "Mission success inside tolerance band — no duration patch required.";
  }

  const percent = Math.round(Math.abs(scaleFactor - 1) * 100);

  if (distanceDeviation === "undershoot") {
    return `Undershoot: increased motor duration by ${percent}%.`;
  }

  return `Overshoot: decreased motor duration by ${percent}%.`;
}
