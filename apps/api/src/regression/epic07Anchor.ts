import { BASELINE_UNDERSHOOT_ACTUAL_DISTANCE_METERS } from "@modubot/training";

/**
 * Frozen EPIC-07 vertical-slice anchors — regression guard for EPIC-07.5 migration streams.
 * Update only when physics, scoring, or heuristic patch behavior intentionally changes.
 */
export const EPIC07_REGRESSION_ANCHOR = {
  missionText: "drive 10 meters",
  baselineActualDistanceMeters: BASELINE_UNDERSHOOT_ACTUAL_DISTANCE_METERS,
  /** Heuristic duration patch after first undershoot run (both motors, ms). */
  patchedDurationMs: 49_427,
  /** Best run actual distance after typical 2-run training success. */
  bestActualDistanceMeters: 9.999_392_850_030_226,
  expectedRunCount: 2,
  expectedStopReason: "success",
  trainingStrategyId: "drive_distance_duration_v1",
  patchSource: "heuristic_optimizer",
  localAi: {
    enabled: false,
    available: false,
    reason: "not_implemented",
  },
} as const;
