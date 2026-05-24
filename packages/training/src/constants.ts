/** Composite score base tier when the mission physically succeeds inside tolerance. */
export const SCORE_TIER_SUCCESS_BASE = 1_000_000_000;

/** Composite score base tier when the mission fails the tolerance band. */
export const SCORE_TIER_FAILED_BASE = 100_000_000;

/** Penalty weight for absolute distance error (meters). */
export const SCORE_WEIGHT_ABSOLUTE_ERROR = 1_000_000;

/** Penalty weight for battery used (Wh). */
export const SCORE_WEIGHT_BATTERY = 1_000;

/** Penalty weight for run duration (ms). */
export const SCORE_WEIGHT_DURATION = 1;

/** EPIC-06 baseline undershoot — reference for optimizer tests. */
export const BASELINE_UNDERSHOOT_ACTUAL_DISTANCE_METERS = 2.8324599364765253;

/** Signed distance error for the EPIC-06 baseline run (10 m target). */
export const BASELINE_UNDERSHOOT_ERROR_METERS = -7.167540063523475;
