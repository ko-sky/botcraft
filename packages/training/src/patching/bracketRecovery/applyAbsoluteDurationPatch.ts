import type { ModuleScript } from "@modubot/dsl";

import { PATCH_MIN_DURATION_MS } from "../constants.js";
import type { ScriptPatch } from "../../schemas/patch.js";

/** Sets all motor ROTATE durations to the same absolute value (symmetric bracket recovery). */
export function applyAbsoluteDurationPatchToScript(params: {
  script: ModuleScript;
  targetDurationMs: number;
  scriptIdSuffix?: string;
  versionSuffix?: string;
}): { patchedScript: ModuleScript; patches: ScriptPatch[] } {
  const durationMs = Math.max(PATCH_MIN_DURATION_MS, Math.round(params.targetDurationMs));
  const patches: ScriptPatch[] = [];

  const patchedCommands = params.script.commands.map((command, commandIndex) => {
    if (command.op !== "ROTATE") {
      return command;
    }

    if (command.durationMs !== durationMs) {
      patches.push({
        axis: "durationMs",
        moduleId: command.moduleId,
        commandIndex,
        previousValue: command.durationMs,
        nextValue: durationMs,
      });
    }

    return {
      ...command,
      durationMs,
    };
  });

  const scriptIdSuffix = params.scriptIdSuffix ?? `_bracket_${durationMs}`;
  const versionSuffix = params.versionSuffix ?? `-br${durationMs}`;

  const patchedScript: ModuleScript = {
    ...params.script,
    scriptId: `${params.script.scriptId}${scriptIdSuffix}`,
    version: `${params.script.version}${versionSuffix}`,
    commands: patchedCommands,
  };

  return { patchedScript, patches };
}
