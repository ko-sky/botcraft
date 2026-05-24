import type { RobotDefinition, ValidationIssue } from "@modubot/domain";
import {
  assertValidModuleScript as assertValidModuleScriptFromDsl,
  DEFAULT_MODULE_SCRIPT_VERSION,
  ModuleScriptValidationError,
  validateModuleScript,
} from "@modubot/dsl";

import type { MvpMotorScriptInput } from "./mvpMotorScriptInput.js";

/** @deprecated Use {@link ValidationIssue} from `@modubot/domain`. */
export type MvpMotorScriptValidationIssue = ValidationIssue;

/** @deprecated Use {@link ModuleScriptValidationError} from `@modubot/dsl`. */
export { ModuleScriptValidationError as MvpMotorScriptValidationError };

function toModuleScript(script: MvpMotorScriptInput) {
  return {
    ...script,
    version: DEFAULT_MODULE_SCRIPT_VERSION,
  };
}

/**
 * @deprecated Use {@link validateModuleScript} from `@modubot/dsl`.
 * Returns a flat issue list for backward compatibility.
 */
export function validateMvpMotorScriptInput(
  script: MvpMotorScriptInput,
  robot: RobotDefinition,
): ValidationIssue[] {
  const result = validateModuleScript(toModuleScript(script), robot);
  return result.ok ? [] : result.issues;
}

/** @deprecated Use {@link assertValidModuleScript} from `@modubot/dsl`. */
export function assertValidMvpMotorScriptInput(
  script: MvpMotorScriptInput,
  robot: RobotDefinition,
): void {
  assertValidModuleScriptFromDsl(toModuleScript(script), robot);
}
