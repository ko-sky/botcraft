/** Strategy id for physical bracket / secant duration recovery (EPIC-09.1 Stream C). */
export const BRACKET_RECOVERY_STRATEGY_ID = "physical_bracket_recovery_v1";

export const BRACKET_RECOVERY_PATCH_REASON =
  "Interpolated duration from undershoot/overshoot bracket";

/** Upper bound multiplier relative to the higher bracket duration. */
export const BRACKET_RECOVERY_MAX_DURATION_MULTIPLIER = 1.25;
