import type { ValidationIssue, ValidationResult } from "@modubot/domain";

import type { ModuleScript } from "../schemas/script.js";

/** @deprecated Use {@link ValidationIssue} from `@modubot/domain`. */
export type CommandValidationIssue = ValidationIssue;

/** @deprecated Use {@link ValidationResult} from `@modubot/domain`. */
export type CommandValidationResult = ValidationResult;

/** Result of structural parse from unknown JSON. */
export type ModuleScriptParseResult =
  | { ok: true; script: ModuleScript }
  | { ok: false; issues: CommandValidationIssue[] };

export class ModuleScriptParseError extends Error {
  readonly issues: CommandValidationIssue[];

  constructor(issues: CommandValidationIssue[]) {
    super(issues.map((issue) => issue.message).join("; "));
    this.name = "ModuleScriptParseError";
    this.issues = issues;
  }
}
