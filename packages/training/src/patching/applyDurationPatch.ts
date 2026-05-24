import type { ModuleScript } from "@modubot/dsl";

import { PATCH_MIN_DURATION_MS } from "./constants.js";
import type { ScriptPatch } from "../schemas/patch.js";

function scaleDurationMs(durationMs: number, scaleFactor: number): number {
  return Math.max(PATCH_MIN_DURATION_MS, Math.round(durationMs * scaleFactor));
}

/** Applies a uniform duration scale to all motor ROTATE commands (keeps left/right synchronized). */
export function applyDurationPatchToScript(params: {
  script: ModuleScript;
  scaleFactor: number;
  scriptIdSuffix?: string;
  versionSuffix?: string;
}): { patchedScript: ModuleScript; patches: ScriptPatch[] } {
  const patches: ScriptPatch[] = [];

  const patchedCommands = params.script.commands.map((command, commandIndex) => {
    if (command.op !== "ROTATE") {
      return command;
    }

    const nextDurationMs = scaleDurationMs(command.durationMs, params.scaleFactor);

    if (nextDurationMs !== command.durationMs) {
      patches.push({
        axis: "durationMs",
        moduleId: command.moduleId,
        commandIndex,
        previousValue: command.durationMs,
        nextValue: nextDurationMs,
        scaleFactor: params.scaleFactor,
      });
    }

    return {
      ...command,
      durationMs: nextDurationMs,
    };
  });

  const scriptIdSuffix =
    params.scriptIdSuffix ?? `_patch_d${Math.round(params.scaleFactor * 1000)}`;
  const versionSuffix = params.versionSuffix ?? `-p${Math.round(params.scaleFactor * 1000)}`;

  const patchedScript: ModuleScript = {
    ...params.script,
    scriptId: `${params.script.scriptId}${scriptIdSuffix}`,
    version: `${params.script.version}${versionSuffix}`,
    commands: patchedCommands,
  };

  return { patchedScript, patches };
}
