/** Minimum actual distance (m) when computing expected proportional scale. */
export const PHYSICAL_SCALE_GUARD_MIN_ACTUAL_METERS = 1e-6;

/** AI scale / expected scale must stay within [min, max] to be physically sane. */
export const PHYSICAL_SCALE_GUARD_MAX_RATIO_FROM_EXPECTED = 1.75;
export const PHYSICAL_SCALE_GUARD_MIN_RATIO_FROM_EXPECTED = 0.5;

export const LOCAL_AI_PHYSICAL_GUARD_REJECTED_CODE = "LOCAL_AI_PHYSICAL_GUARD_REJECTED";
