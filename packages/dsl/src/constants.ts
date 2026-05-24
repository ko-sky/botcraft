/** Default DSL version applied to legacy scripts missing a version field. */
export const DEFAULT_MODULE_SCRIPT_VERSION = "1.0.0";

/** MVP executable module command operations. Extend this set in later epics. */
export const MVP_MODULE_COMMAND_OPS = ["ROTATE"] as const;

export type MvpModuleCommandOp = (typeof MVP_MODULE_COMMAND_OPS)[number];
