import { z } from "zod";

import { normalizeLegacyModuleScript } from "../compatibility/normalizeLegacyModuleScript.js";
import {
  type CommandValidationIssue,
  ModuleScriptParseError,
  type ModuleScriptParseResult,
} from "../validation/validationTypes.js";
import { moduleCommandSchema } from "./commands.js";

export const moduleScriptSchema = z.object({
  scriptId: z.string().min(1),
  robotId: z.string().min(1),
  version: z.string().min(1),
  commands: z.array(moduleCommandSchema).min(1),
});

export type ModuleScript = z.infer<typeof moduleScriptSchema>;

function zodIssuesToCommandIssues(error: z.ZodError): CommandValidationIssue[] {
  return error.issues.map((issue) => ({
    code: "MODULE_SCRIPT_PARSE_ERROR",
    message: issue.message,
    ...(issue.path.length > 0 ? { path: issue.path.join(".") } : {}),
  }));
}

/** Parses unknown JSON into a {@link ModuleScript} after legacy normalization. */
export function parseModuleScript(value: unknown): ModuleScript {
  const result = safeParseModuleScript(value);

  if (!result.ok) {
    throw new ModuleScriptParseError(result.issues);
  }

  return result.script;
}

/** Safe structural parse — does not validate against a robot definition. */
export function safeParseModuleScript(value: unknown): ModuleScriptParseResult {
  const normalized = normalizeLegacyModuleScript(value);
  const parsed = moduleScriptSchema.safeParse(normalized);

  if (!parsed.success) {
    return { ok: false, issues: zodIssuesToCommandIssues(parsed.error) };
  }

  return { ok: true, script: parsed.data };
}
