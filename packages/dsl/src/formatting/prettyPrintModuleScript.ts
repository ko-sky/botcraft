import type { MotorRotateCommand, ModuleCommand } from "../schemas/commands.js";
import type { ModuleScript } from "../schemas/script.js";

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
  const commands = script.commands.map(prettyPrintModuleCommand);

  return [...header, ...commands].join("\n");
}
