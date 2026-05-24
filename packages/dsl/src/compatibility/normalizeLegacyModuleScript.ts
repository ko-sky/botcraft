import { DEFAULT_MODULE_SCRIPT_VERSION } from "../constants.js";

type JsonRecord = Record<string, unknown>;

/**
 * Canonical object shape after legacy field normalization.
 * Suitable input for {@link parseModuleScript} — schema parse may still reject invalid values.
 */
export type ModuleScriptCompatibleInput = {
  scriptId: unknown;
  robotId: unknown;
  version: string;
  commands: unknown;
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function normalizeCommandRecord(record: JsonRecord): JsonRecord {
  const moduleId = record.moduleId ?? record.module_id;
  const op = record.op ?? record.operation;
  const durationMs = record.durationMs ?? record.duration_ms;
  const speed = record.speed;

  const normalized: JsonRecord = {};

  if (moduleId !== undefined) {
    normalized.moduleId = moduleId;
  }

  if (op !== undefined) {
    normalized.op = op;
  }

  const speedValue = readNumber(speed);
  if (speedValue !== undefined) {
    normalized.speed = speedValue;
  }

  const durationValue = readNumber(durationMs);
  if (durationValue !== undefined) {
    normalized.durationMs = durationValue;
  }

  return normalized;
}

/**
 * Normalizes EPIC-00 legacy module script JSON into a ModuleScript-compatible object.
 *
 * Supported command aliases:
 * - `operation` → `op`
 * - `module_id` → `moduleId`
 * - `duration_ms` → `durationMs`
 *
 * Adds `version: "1.0.0"` when missing. Does not support arbitrary unknown field names.
 */
export function normalizeLegacyModuleScript(value: unknown): ModuleScriptCompatibleInput {
  if (!isRecord(value)) {
    return {
      scriptId: value,
      robotId: undefined,
      version: DEFAULT_MODULE_SCRIPT_VERSION,
      commands: value,
    };
  }

  const version = readString(value.version) ?? DEFAULT_MODULE_SCRIPT_VERSION;
  const commands = value.commands;

  if (!Array.isArray(commands)) {
    return {
      scriptId: value.scriptId,
      robotId: value.robotId,
      version,
      commands,
    };
  }

  return {
    scriptId: value.scriptId,
    robotId: value.robotId,
    version,
    commands: commands.map((command) =>
      isRecord(command) ? normalizeCommandRecord(command) : command,
    ),
  };
}

/**
 * @deprecated Use {@link normalizeLegacyModuleScript}.
 */
export function normalizeLegacyMotorScriptJson(value: unknown): unknown {
  return normalizeLegacyModuleScript(value);
}
