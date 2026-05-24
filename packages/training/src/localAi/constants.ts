/** Patch strategy id for the optional local AI controller (EPIC-08). */
export const LOCAL_AI_CONTROLLER_STRATEGY_ID = "local_ai_controller_v1";

/** Default policy head for MVP — motor duration tuning on installed motor modules. */
export const LOCAL_AI_DEFAULT_POLICY_HEAD_ID = "motor_duration_v1";

/** Known policy heads — architecture allows registering future heads without breaking contracts. */
export const LOCAL_AI_POLICY_HEAD_IDS = [
  LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
  // Future: motor_speed_v1, sensor_scan_v1, camera_track_v1, manipulator_reach_v1, …
] as const;

/** Top-level keys that must never appear on an AI controller proposal (untrusted output). */
export const LOCAL_AI_FORBIDDEN_PROPOSAL_KEYS = [
  "script",
  "commands",
  "moduleScript",
  "executableCode",
  "executable",
  "plan",
  "instructionPlan",
] as const;
