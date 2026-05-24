import type { RobotDefinition } from "@modubot/domain";
import { prettyPrintModuleScript } from "@modubot/dsl";

import { compileMissionIntent, MISSION_COMPILE_CODES } from "../compiler/compileMissionIntent.js";
import { parseMissionText } from "../parser/parseMissionText.js";
import type {
  CompilerIssue,
  ParseAndCompileConfig,
  ParseAndCompileFailure,
  ParseAndCompilePhase,
  ParseAndCompileResult,
} from "../types/compilerTypes.js";

function normalizeSourceText(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function compileFailurePhase(issues: CompilerIssue[]): Exclude<ParseAndCompilePhase, "parse"> {
  if (
    issues.some((issue) => issue.code.startsWith(`${MISSION_COMPILE_CODES.VALIDATION_FAILED}:`))
  ) {
    return "validate";
  }

  return "compile";
}

function buildFailure(partial: Omit<ParseAndCompileFailure, "status">): ParseAndCompileFailure {
  return {
    status: "failed",
    ...partial,
  };
}

/**
 * End-to-end MVP orchestration:
 * mission text → MissionIntent → ModuleScript → DSL validation.
 *
 * Pure and deterministic — no simulation, API, AI, or persistence.
 */
export function parseAndCompileMission(
  text: string,
  robot: RobotDefinition,
  _config: ParseAndCompileConfig = {},
): ParseAndCompileResult {
  const sourceText = normalizeSourceText(text);
  const parsed = parseMissionText(text);

  if (!parsed.ok) {
    return buildFailure({
      sourceText,
      phase: "parse",
      issues: parsed.issues,
      notes: [],
    });
  }

  const compiled = compileMissionIntent(parsed.intent, robot);

  if (!compiled.ok) {
    const phase = compileFailurePhase(compiled.issues);

    return buildFailure({
      sourceText: parsed.sourceText,
      phase,
      issues: compiled.issues,
      notes: compiled.notes,
      intent: parsed.intent,
      ...(compiled.script !== undefined ? { script: compiled.script } : {}),
      ...(compiled.script !== undefined
        ? { prettyScript: prettyPrintModuleScript(compiled.script) }
        : {}),
      ...(compiled.validationResult !== undefined
        ? { validationResult: compiled.validationResult }
        : {}),
      ...(compiled.strategy !== undefined ? { strategy: compiled.strategy } : {}),
    });
  }

  return {
    status: "success",
    sourceText: parsed.sourceText,
    intent: parsed.intent,
    script: compiled.script,
    prettyScript: prettyPrintModuleScript(compiled.script),
    validationResult: compiled.validationResult,
    notes: compiled.notes,
    strategy: compiled.strategy,
  };
}
