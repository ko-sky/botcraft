import type { MotorRotateCommand, ModuleCommand } from "../schemas/commands.js";
import type { ModuleScript } from "../schemas/script.js";
import { parseStraightDriveSegments } from "../segmentation/straightDriveSegments.js";

function prettyPrintMotorRotateCommand(command: MotorRotateCommand): string {
  return `${command.moduleId}.rotate(speed=${command.speed}, durationMs=${command.durationMs})`;
}

/** Renders a single hardware-facing module command line. */
export function prettyPrintModuleCommand(command: ModuleCommand): string {
  return prettyPrintMotorRotateCommand(command);
}

/** Renders a module script as human-readable hardware-facing lines. */
export function prettyPrintModuleScript(script: ModuleScript): string {
  const header = [
    `# scriptId: ${script.scriptId}`,
    `# robotId: ${script.robotId}`,
    `# version: ${script.version}`,
  ];
  const segments = parseStraightDriveSegments(script.commands);

  if (segments === null || segments.length <= 1) {
    const commands = script.commands.map(prettyPrintModuleCommand);
    return [...header, ...commands].join("\n");
  }

  const segmentLines: string[] = [`# movement segments: ${segments.length}`];

  for (let index = 0; index < segments.length; index += 1) {
    const left = script.commands[index * 2];
    const right = script.commands[index * 2 + 1];
    if (left === undefined || right === undefined) {
      continue;
    }

    segmentLines.push(`# segment ${index + 1}`);
    segmentLines.push(prettyPrintMotorRotateCommand(left));
    segmentLines.push(prettyPrintMotorRotateCommand(right));
  }

  return [...header, ...segmentLines].join("\n");
}
