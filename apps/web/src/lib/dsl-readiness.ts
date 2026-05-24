/**
 * Read-only DSL readiness data for the Training Lab screen.
 * Duplicated here so the web app does not depend on @modubot/dsl or call validation APIs.
 */
export const dslReadiness = {
  status: "ready" as const,
  package: "@modubot/dsl",
  supportedCommand: "ROTATE",
  supportedModules: ["left_motor", "right_motor"] as const,
  referenceScript: "drive-10m-initial-script.json",
  validation: "static robot/module validation",
  nextEpic: "EPIC-07 — Training Loop / Script Optimizer",
} as const;

/** Pretty-printed reference script (read-only example). */
export const referenceScriptPrettyPrint = [
  "left_motor.rotate(speed=0.70, durationMs=14000)",
  "right_motor.rotate(speed=0.70, durationMs=14000)",
] as const;
