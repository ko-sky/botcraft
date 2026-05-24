import type { ModuleScript } from "@modubot/dsl";

import type { InstructionPatchChange } from "../schemas/instructionPatchView.js";
import type { ScriptPatch } from "../schemas/patch.js";

function findRotateCommandIndex(
  script: ModuleScript,
  moduleId: string,
  commandIndex?: number,
): number | undefined {
  if (commandIndex !== undefined) {
    const command = script.commands[commandIndex];
    if (command?.moduleId === moduleId && command.op === "ROTATE") {
      return commandIndex;
    }
    return undefined;
  }

  return script.commands.findIndex(
    (command) => command.moduleId === moduleId && command.op === "ROTATE",
  );
}

/** Apply bounded instruction patch changes to a module script (backend-owned, post-validation). */
export function applyInstructionPatchChanges(params: {
  script: ModuleScript;
  changes: readonly InstructionPatchChange[];
  scriptIdSuffix?: string;
  versionSuffix?: string;
}): { patchedScript: ModuleScript; patches: ScriptPatch[] } {
  const patches: ScriptPatch[] = [];
  const commands = params.script.commands.map((command) => ({ ...command }));

  for (const change of params.changes) {
    const index = findRotateCommandIndex(params.script, change.moduleId, change.commandIndex);

    if (index === undefined || index < 0) {
      continue;
    }

    const command = commands[index]!;

    if (command.op !== "ROTATE") {
      continue;
    }

    const previousValue = change.field === "durationMs" ? command.durationMs : command.speed;
    const nextValue = Math.round(change.nextValue);

    if (change.field === "durationMs") {
      commands[index] = { ...command, durationMs: nextValue };
    } else {
      commands[index] = { ...command, speed: nextValue };
    }

    patches.push({
      axis: change.field,
      moduleId: change.moduleId,
      commandIndex: index,
      previousValue,
      nextValue,
      ...(change.scaleFactor !== undefined ? { scaleFactor: change.scaleFactor } : {}),
    });
  }

  const suffix = params.scriptIdSuffix ?? "_ai_patch";
  const versionSuffix = params.versionSuffix ?? "-ai";

  const patchedScript: ModuleScript = {
    ...params.script,
    scriptId: `${params.script.scriptId}${suffix}`,
    version: `${params.script.version}${versionSuffix}`,
    commands,
  };

  return { patchedScript, patches };
}
