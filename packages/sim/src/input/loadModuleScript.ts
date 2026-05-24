import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { RobotDefinition } from "@modubot/domain";
import {
  assertValidModuleScript,
  ModuleScriptValidationError,
  parseModuleScript,
  type ModuleScript,
} from "@modubot/dsl";

/** Repo-relative path to the EPIC-00 reference motor script. */
export const REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH =
  "examples/scripts/drive-10m-initial-script.json";

function defaultRepoRoot(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "../../../..");
}

/** Parses legacy or canonical JSON into a formal {@link ModuleScript}. */
export function loadModuleScriptFromJson(value: unknown): ModuleScript {
  return parseModuleScript(value);
}

/** Parses and statically validates a module script for a robot via `@modubot/dsl`. */
export function parseAndValidateModuleScript(value: unknown, robot: RobotDefinition): ModuleScript {
  const script = loadModuleScriptFromJson(value);
  assertValidModuleScript(script, robot);
  return script;
}

/** Loads the EPIC-00 reference script from disk through DSL normalization. */
export function loadReferenceDrive10mModuleScript(
  repoRoot: string = defaultRepoRoot(),
): ModuleScript {
  const raw = readFileSync(join(repoRoot, REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH), "utf8");
  return loadModuleScriptFromJson(JSON.parse(raw) as unknown);
}

/** Loads and validates the EPIC-00 reference script for a robot. */
export function loadAndValidateReferenceDrive10mModuleScript(
  robot: RobotDefinition,
  repoRoot: string = defaultRepoRoot(),
): ModuleScript {
  const script = loadReferenceDrive10mModuleScript(repoRoot);
  assertValidModuleScript(script, robot);
  return script;
}

export { ModuleScriptValidationError };
