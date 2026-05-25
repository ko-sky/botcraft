/** Minimum along-track progress when scaling drive phase duration. */
export const PATCH_MIN_ALONG_TRACK_METERS = 0.05;

/** Heading error below this threshold means turn phase is acceptable — patch drive only. */
export const REACH_POINT_HEADING_ERROR_THRESHOLD_RAD = (3 * Math.PI) / 180;

export { PATCH_MAX_DURATION_SCALE } from "./constants.js";

/** Default patch strategy identifier for reach-point phase-aware duration tuning. */
export const REACH_POINT_PHASE_PATCH_STRATEGY_ID = "reach_point_phase_patch_v1";
