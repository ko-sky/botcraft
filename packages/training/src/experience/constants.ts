/** Strong positive reward when mission reaches the tolerance band. */
export const REWARD_SUCCESS_BONUS = 100;

/** Reward per meter of absolute distance error reduction (improvement). */
export const REWARD_ERROR_IMPROVEMENT_WEIGHT = 10;

/** Penalty multiplier per meter of absolute distance error increase (worsening). */
export const REWARD_ERROR_WORSENING_WEIGHT = 15;

/** Flat penalty when a patch is rejected or invalid. */
export const REWARD_INVALID_PATCH_PENALTY = -50;

/** Secondary penalty weight for run duration (ms). */
export const REWARD_DURATION_COST_WEIGHT = 0.000_1;

/** Secondary penalty weight for battery used (Wh). */
export const REWARD_BATTERY_COST_WEIGHT = 0.5;

/** Bonus when consecutive transitions both reduce absolute error. */
export const REWARD_STABILITY_BONUS = 5;

/** Minimum absolute error improvement (m) to qualify for stability bonus. */
export const REWARD_STABILITY_MIN_IMPROVEMENT_METERS = 0.01;
