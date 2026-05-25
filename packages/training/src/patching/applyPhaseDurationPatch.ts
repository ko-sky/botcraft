import type { ModuleScript } from "@modubot/dsl";
import {
  buildReachPointScriptCommands,
  getDifferentialDriveTotalDurationMs,
  parseDifferentialDrivePhases,
} from "@modubot/dsl";

import { PATCH_MIN_DURATION_MS } from "./constants.js";
import type { ScriptPatch } from "../schemas/patch.js";

export type DifferentialPhaseKind = "turn_in_place" | "straight_drive";

function buildDurationPatches(
  previousCommands: ModuleScript["commands"],
  patchedCommands: ModuleScript["commands"],
  scaleFactor?: number,
): ScriptPatch[] {
  const patches: ScriptPatch[] = [];

  for (const [commandIndex, command] of patchedCommands.entries()) {
    const previous = previousCommands[commandIndex];
    if (previous !== undefined && previous.durationMs !== command.durationMs) {
      patches.push({
        axis: "durationMs",
        moduleId: command.moduleId,
        commandIndex,
        previousValue: previous.durationMs,
        nextValue: command.durationMs,
        ...(scaleFactor !== undefined ? { scaleFactor } : {}),
      });
    }
  }

  return patches;
}

/** Scales duration of one differential-drive phase only (turn or drive). */
export function applyPhaseDurationPatchToScript(params: {
  script: ModuleScript;
  targetPhaseKind: DifferentialPhaseKind;
  scaleFactor: number;
  scriptIdSuffix?: string;
  versionSuffix?: string;
}): { patchedScript: ModuleScript; patches: ScriptPatch[] } {
  const phases = parseDifferentialDrivePhases(params.script.commands);

  if (phases === null || phases.length === 0) {
    throw new Error("applyPhaseDurationPatchToScript requires a valid differential-drive script.");
  }

  const previousCommands = params.script.commands;
  const scaledPhases = phases.map((phase) => {
    if (phase.kind !== params.targetPhaseKind) {
      return phase;
    }

    return {
      ...phase,
      durationMs: Math.max(
        PATCH_MIN_DURATION_MS,
        Math.round(phase.durationMs * params.scaleFactor),
      ),
    };
  });

  const turnPhases = scaledPhases
    .filter((phase) => phase.kind === "turn_in_place")
    .map((phase) => ({
      leftSpeed: phase.leftSpeed,
      rightSpeed: phase.rightSpeed,
      totalDurationMs: phase.durationMs,
    }));

  const drivePhases = scaledPhases
    .filter((phase) => phase.kind === "straight_drive")
    .map((phase) => ({
      speed: phase.speed,
      totalDurationMs: phase.durationMs,
    }));

  const patchedCommands = buildReachPointScriptCommands({
    ...(turnPhases.length > 0 ? { turnPhases } : {}),
    drivePhases,
  });

  const totalDurationMs = getDifferentialDriveTotalDurationMs(patchedCommands);
  const scriptIdSuffix =
    params.scriptIdSuffix ??
    `_phase_${params.targetPhaseKind}_d${Math.round(totalDurationMs / 1000)}`;
  const versionSuffix = params.versionSuffix ?? `-ph${Math.round(params.scaleFactor * 100)}`;

  const patchedScript: ModuleScript = {
    ...params.script,
    scriptId: `${params.script.scriptId}${scriptIdSuffix}`,
    version: `${params.script.version}${versionSuffix}`,
    commands: patchedCommands,
  };

  const patches = buildDurationPatches(
    previousCommands,
    patchedScript.commands,
    params.scaleFactor,
  );

  return { patchedScript, patches };
}
