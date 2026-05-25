import type { ModuleScript } from "@modubot/dsl";
import {
  buildStraightDriveSegmentCommands,
  getStraightDriveTotalDurationMs,
  parseDifferentialDrivePhases,
  parseStraightDriveSegments,
  splitDurationIntoSegments,
  buildReachPointScriptCommands,
} from "@modubot/dsl";

import { PATCH_MIN_DURATION_MS } from "./constants.js";
import type { ScriptPatch } from "../schemas/patch.js";

function resolveSegmentSpeed(script: ModuleScript): number {
  const segments = parseStraightDriveSegments(script.commands);
  return segments?.[0]?.speed ?? script.commands[0]?.speed ?? 0.7;
}

function buildResegmentedScript(params: {
  script: ModuleScript;
  totalDurationMs: number;
  scriptIdSuffix?: string;
  versionSuffix?: string;
}): {
  patchedScript: ModuleScript;
  patches: ScriptPatch[];
  previousCommands: ModuleScript["commands"];
} {
  const differentialPhases = parseDifferentialDrivePhases(params.script.commands);

  if (differentialPhases !== null && differentialPhases.length > 0) {
    const previousTotal = differentialPhases.reduce((sum, phase) => sum + phase.durationMs, 0);
    const scaleFactor = previousTotal > 0 ? params.totalDurationMs / previousTotal : 1;

    const turnPhases = differentialPhases
      .filter((phase) => phase.kind === "turn_in_place")
      .map((phase) => ({
        leftSpeed: phase.leftSpeed,
        rightSpeed: phase.rightSpeed,
        totalDurationMs: Math.max(1, Math.round(phase.durationMs * scaleFactor)),
      }));

    const drivePhases = differentialPhases
      .filter((phase) => phase.kind === "straight_drive")
      .map((phase) => ({
        speed: phase.speed,
        totalDurationMs: Math.max(1, Math.round(phase.durationMs * scaleFactor)),
      }));

    const patchedCommands = buildReachPointScriptCommands({
      ...(turnPhases.length > 0 ? { turnPhases } : {}),
      drivePhases,
    });

    const scriptIdSuffix =
      params.scriptIdSuffix ?? `_patch_d${Math.round(params.totalDurationMs / 1000)}`;
    const versionSuffix = params.versionSuffix ?? `-p${Math.round(params.totalDurationMs / 1000)}`;

    const patchedScript: ModuleScript = {
      ...params.script,
      scriptId: `${params.script.scriptId}${scriptIdSuffix}`,
      version: `${params.script.version}${versionSuffix}`,
      commands: patchedCommands,
    };

    return {
      patchedScript,
      patches: [],
      previousCommands: params.script.commands,
    };
  }

  const speed = resolveSegmentSpeed(params.script);
  const segmentDurationsMs = splitDurationIntoSegments(params.totalDurationMs);
  const patchedCommands = buildStraightDriveSegmentCommands({
    speed,
    segmentDurationsMs,
  });

  const scriptIdSuffix =
    params.scriptIdSuffix ?? `_patch_d${Math.round(params.totalDurationMs / 1000)}`;
  const versionSuffix = params.versionSuffix ?? `-p${Math.round(params.totalDurationMs / 1000)}`;

  const patchedScript: ModuleScript = {
    ...params.script,
    scriptId: `${params.script.scriptId}${scriptIdSuffix}`,
    version: `${params.script.version}${versionSuffix}`,
    commands: patchedCommands,
  };

  return {
    patchedScript,
    patches: [],
    previousCommands: params.script.commands,
  };
}

function buildDurationPatches(
  previousCommands: ModuleScript["commands"],
  patchedCommands: ModuleScript["commands"],
  scaleFactor?: number,
): ScriptPatch[] {
  const patches: ScriptPatch[] = [];
  const previousTotal = getStraightDriveTotalDurationMs(previousCommands);
  const nextTotal = getStraightDriveTotalDurationMs(patchedCommands);

  if (previousTotal !== nextTotal) {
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
  }

  return patches;
}

/** Applies a uniform duration scale to straight-drive scripts, re-segmenting when needed. */
export function applyDurationPatchToScript(params: {
  script: ModuleScript;
  scaleFactor: number;
  scriptIdSuffix?: string;
  versionSuffix?: string;
}): { patchedScript: ModuleScript; patches: ScriptPatch[] } {
  const previousTotal = getStraightDriveTotalDurationMs(params.script.commands);
  const nextTotal = Math.max(PATCH_MIN_DURATION_MS, Math.round(previousTotal * params.scaleFactor));

  const { patchedScript, previousCommands } = buildResegmentedScript({
    script: params.script,
    totalDurationMs: nextTotal,
    ...(params.scriptIdSuffix !== undefined ? { scriptIdSuffix: params.scriptIdSuffix } : {}),
    ...(params.versionSuffix !== undefined ? { versionSuffix: params.versionSuffix } : {}),
  });

  const patches = buildDurationPatches(
    previousCommands,
    patchedScript.commands,
    params.scaleFactor,
  );

  return { patchedScript, patches };
}

/** Sets total straight-drive duration and rebuilds valid sequential segments. */
export function applyAbsoluteDurationPatchToScript(params: {
  script: ModuleScript;
  targetDurationMs: number;
  scriptIdSuffix?: string;
  versionSuffix?: string;
}): { patchedScript: ModuleScript; patches: ScriptPatch[] } {
  const durationMs = Math.max(PATCH_MIN_DURATION_MS, Math.round(params.targetDurationMs));
  const { patchedScript, previousCommands } = buildResegmentedScript({
    script: params.script,
    totalDurationMs: durationMs,
    ...(params.scriptIdSuffix !== undefined ? { scriptIdSuffix: params.scriptIdSuffix } : {}),
    ...(params.versionSuffix !== undefined ? { versionSuffix: params.versionSuffix } : {}),
  });

  const scaleFactor =
    getStraightDriveTotalDurationMs(previousCommands) > 0
      ? durationMs / getStraightDriveTotalDurationMs(previousCommands)
      : undefined;

  const patches = buildDurationPatches(previousCommands, patchedScript.commands, scaleFactor);

  return { patchedScript, patches };
}
