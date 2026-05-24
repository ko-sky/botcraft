/** Minimum duration scale when reducing motor time after overshoot. */
export const PATCH_MIN_DURATION_SCALE = 0.5;

/** Maximum duration scale when increasing motor time after undershoot. */
export const PATCH_MAX_DURATION_SCALE = 4;

/** Smallest allowed motor command duration after patching (ms). */
export const PATCH_MIN_DURATION_MS = 1;

/** Fallback relative increase when actual distance is zero and undershoot cannot be scaled proportionally. */
export const PATCH_UNDERSHOOT_FALLBACK_INCREASE_PERCENT = 20;

/** Default patch strategy identifier for drive-distance duration tuning. */
export const DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID = "drive_distance_duration_v1";
