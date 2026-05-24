import { z } from "zod";

import { MVP_MODULE_COMMAND_OPS } from "../constants.js";
import {
  type CommandValidationIssue,
  ModuleScriptParseError,
} from "../validation/validationTypes.js";

export const mvpModuleCommandOpSchema = z.enum(MVP_MODULE_COMMAND_OPS);

/**
 * Hardware-facing rotate command for a drive motor module.
 *
 * Future command schemas (STOP, SET_SPEED, …) will extend {@link moduleCommandSchema}
 * as a discriminated union on `op` without executable sim behavior until implemented.
 */
export const motorRotateCommandSchema = z.object({
  moduleId: z.string().min(1),
  op: z.literal("ROTATE"),
  speed: z.number().min(-1).max(1),
  durationMs: z.number().positive(),
});

/** MVP module command — currently only {@link MotorRotateCommand}. */
export const moduleCommandSchema = motorRotateCommandSchema;

export type MotorRotateCommand = z.infer<typeof motorRotateCommandSchema>;
export type ModuleCommand = z.infer<typeof moduleCommandSchema>;

export type ModuleCommandParseResult =
  | { ok: true; command: ModuleCommand }
  | { ok: false; issues: CommandValidationIssue[] };

function zodIssuesToCommandIssues(error: z.ZodError): CommandValidationIssue[] {
  return error.issues.map((issue) => ({
    code: "MODULE_COMMAND_PARSE_ERROR",
    message: issue.message,
    ...(issue.path.length > 0 ? { path: issue.path.join(".") } : {}),
  }));
}

export function parseMotorRotateCommand(value: unknown): MotorRotateCommand {
  return motorRotateCommandSchema.parse(value);
}

export function safeParseModuleCommand(value: unknown): ModuleCommandParseResult {
  const parsed = moduleCommandSchema.safeParse(value);

  if (!parsed.success) {
    return { ok: false, issues: zodIssuesToCommandIssues(parsed.error) };
  }

  return { ok: true, command: parsed.data };
}

export function parseModuleCommand(value: unknown): ModuleCommand {
  const result = safeParseModuleCommand(value);

  if (!result.ok) {
    throw new ModuleScriptParseError(result.issues);
  }

  return result.command;
}
