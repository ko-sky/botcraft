import type { ModuleScript } from "@modubot/dsl";
import { getStraightDriveTotalDurationMs, parseStraightDriveSegments } from "@modubot/dsl";

import type { TrainingRun } from "../../schemas/run.js";

/** True when commands form valid sequential straight-drive segment pairs. */
export function hasSymmetricMotorDurationPattern(script: ModuleScript): boolean {
  return parseStraightDriveSegments(script.commands) !== null;
}

/** Total sequential movement duration for bracket interpolation and patching. */
export function meanMotorDurationMs(script: ModuleScript): number {
  return getStraightDriveTotalDurationMs(script.commands);
}

export function scriptsShareMotorPattern(a: ModuleScript, b: ModuleScript): boolean {
  const segmentsA = parseStraightDriveSegments(a.commands);
  const segmentsB = parseStraightDriveSegments(b.commands);

  if (
    segmentsA === null ||
    segmentsB === null ||
    segmentsA.length === 0 ||
    segmentsB.length === 0
  ) {
    return false;
  }

  return segmentsA[0]!.speed === segmentsB[0]!.speed;
}

export function runsShareMotorPattern(a: TrainingRun, b: TrainingRun): boolean {
  return scriptsShareMotorPattern(a.script, b.script);
}
