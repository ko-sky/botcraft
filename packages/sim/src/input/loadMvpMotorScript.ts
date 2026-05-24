import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

import {
  loadAndValidateReferenceDrive10mModuleScript,
  loadModuleScriptFromJson,
  loadReferenceDrive10mModuleScript,
  parseAndValidateModuleScript,
  REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH,
} from "./loadModuleScript.js";
import type { MvpMotorScriptInput } from "./mvpMotorScriptInput.js";

export {
  loadAndValidateReferenceDrive10mModuleScript,
  loadModuleScriptFromJson,
  loadReferenceDrive10mModuleScript,
  parseAndValidateModuleScript,
  REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH,
};

/** @deprecated Use {@link loadModuleScriptFromJson}. */
export function loadMvpMotorScriptFromJson(value: unknown): MvpMotorScriptInput {
  return stripVersion(loadModuleScriptFromJson(value));
}

/** @deprecated Use {@link parseAndValidateModuleScript}. */
export function parseAndValidateMvpMotorScriptInput(
  value: unknown,
  robot: RobotDefinition,
): MvpMotorScriptInput {
  return stripVersion(parseAndValidateModuleScript(value, robot));
}

/** @deprecated Use {@link loadReferenceDrive10mModuleScript}. */
export function loadReferenceDrive10mMotorScript(
  repoRoot: string = join(dirname(fileURLToPath(import.meta.url)), "../../../.."),
): MvpMotorScriptInput {
  return stripVersion(loadReferenceDrive10mModuleScript(repoRoot));
}

/** @deprecated Use {@link loadAndValidateReferenceDrive10mModuleScript}. */
export function loadAndValidateReferenceDrive10mMotorScript(
  robot: RobotDefinition,
  repoRoot: string = join(dirname(fileURLToPath(import.meta.url)), "../../../.."),
): MvpMotorScriptInput {
  return stripVersion(loadAndValidateReferenceDrive10mModuleScript(robot, repoRoot));
}

function stripVersion(script: ModuleScript): MvpMotorScriptInput {
  const { version: _version, ...rest } = script;
  return rest;
}

/** @deprecated Use {@link loadReferenceDrive10mModuleScript}. */
export function loadReferenceDrive10mMotorScriptFromDisk(
  repoRoot: string = join(dirname(fileURLToPath(import.meta.url)), "../../../.."),
): MvpMotorScriptInput {
  const raw = readFileSync(join(repoRoot, REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH), "utf8");
  return loadMvpMotorScriptFromJson(JSON.parse(raw) as unknown);
}
