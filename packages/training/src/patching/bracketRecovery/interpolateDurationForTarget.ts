import { PATCH_MIN_DURATION_MS } from "../constants.js";
import { meanMotorDurationMs } from "./motorPattern.js";
import type { DurationBracket } from "./findDurationBracket.js";
import { BRACKET_RECOVERY_MAX_DURATION_MULTIPLIER } from "./constants.js";

export type InterpolateDurationParams = {
  bracket: DurationBracket;
  targetDistanceMeters: number;
};

/**
 * Linear interpolation on actualDistanceMeters vs durationMs to estimate target duration.
 */
export function interpolateDurationForTarget(params: InterpolateDurationParams): number {
  const { bracket, targetDistanceMeters } = params;
  const lowerActual = bracket.lowerRun.metrics.actualDistanceMeters;
  const upperActual = bracket.upperRun.metrics.actualDistanceMeters;
  const lowerDuration = meanMotorDurationMs(bracket.lowerRun.script);
  const upperDuration = meanMotorDurationMs(bracket.upperRun.script);

  const span = upperActual - lowerActual;
  if (span <= 0) {
    return Math.round(lowerDuration);
  }

  const fraction = (targetDistanceMeters - lowerActual) / span;
  const raw = lowerDuration + fraction * (upperDuration - lowerDuration);

  const minBound = PATCH_MIN_DURATION_MS;
  const maxBound = Math.max(
    minBound,
    Math.round(upperDuration * BRACKET_RECOVERY_MAX_DURATION_MULTIPLIER),
  );

  return Math.round(Math.min(maxBound, Math.max(minBound, raw)));
}
