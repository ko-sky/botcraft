import type { ModuleScript } from "@modubot/dsl";

import type { TrainingRun } from "../../schemas/run.js";

function motorRotateCommands(script: ModuleScript) {
  return script.commands.filter((command) => command.op === "ROTATE");
}

/** True when all motor ROTATE commands share the same speed and durationMs. */
export function hasSymmetricMotorDurationPattern(script: ModuleScript): boolean {
  const rotates = motorRotateCommands(script);
  if (rotates.length === 0) {
    return false;
  }

  const reference = rotates[0]!;
  return rotates.every(
    (command) => command.durationMs === reference.durationMs && command.speed === reference.speed,
  );
}

export function meanMotorDurationMs(script: ModuleScript): number {
  const rotates = motorRotateCommands(script);
  if (rotates.length === 0) {
    return 0;
  }

  return rotates.reduce((sum, command) => sum + command.durationMs, 0) / rotates.length;
}

export function scriptsShareMotorPattern(a: ModuleScript, b: ModuleScript): boolean {
  const rotatesA = motorRotateCommands(a);
  const rotatesB = motorRotateCommands(b);

  if (rotatesA.length !== rotatesB.length || rotatesA.length === 0) {
    return false;
  }

  if (!hasSymmetricMotorDurationPattern(a) || !hasSymmetricMotorDurationPattern(b)) {
    return false;
  }

  const refA = rotatesA[0]!;
  const refB = rotatesB[0]!;

  return refA.speed === refB.speed;
}

export function runsShareMotorPattern(a: TrainingRun, b: TrainingRun): boolean {
  return scriptsShareMotorPattern(a.script, b.script);
}
