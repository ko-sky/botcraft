/**
 * Read-only parser/compiler readiness data for the Training Lab screen.
 * Duplicated here so the web app does not depend on @modubot/compiler or call compiler APIs.
 */
export const compilerReadiness = {
  status: "ready" as const,
  package: "@modubot/compiler",
  supportedInput: "drive 10 meters",
  parserOutput: "DriveDistanceMissionIntent",
  compilerOutput: "ModuleScript",
  validation: "validateModuleScript()",
  nextEpic: "EPIC-07 — Training Loop / Script Optimizer",
} as const;

/** Static parse+compile example (read-only). */
export const compilerStaticExample = {
  input: "drive 10 meters",
  intentSummary: "drive_distance / forward / 10m / ±0.2m",
  compiledScript: [
    "left_motor.rotate(speed=0.7, durationMs=14000)",
    "right_motor.rotate(speed=0.7, durationMs=14000)",
  ],
} as const;
