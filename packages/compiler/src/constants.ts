/** Default success band when mission text omits tolerance. Re-exported from domain. */
export { DEFAULT_MISSION_TOLERANCE_METERS as DEFAULT_TOLERANCE_METERS } from "@modubot/domain";

/**
 * Baseline naive compile parameters from the EPIC-00 reference script.
 * Used for deterministic initial scripts — not tuned for simulation success.
 */
export const REFERENCE_DRIVE_DISTANCE_METERS = 10;
export const REFERENCE_MOTOR_SPEED = 0.7;
export const REFERENCE_TURN_MOTOR_SPEED = 0.7;
export const REFERENCE_DURATION_MS = 14_000;
