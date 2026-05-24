import type { DriveDistanceMissionIntent, ValidationResult } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

/** Structured compiler/parser diagnostic. */
export type CompilerIssue = {
  code: string;
  message: string;
  path?: string;
};

/** Explainability note attached to successful compile output. */
export type CompilerNote = {
  code: string;
  message: string;
};

/** Documents how a mission intent was compiled into module commands. */
export type CompileStrategy = {
  id: string;
  description: string;
};

/** Phase where parse+compile orchestration stopped on failure. */
export type ParseAndCompilePhase = "parse" | "compile" | "validate";

/**
 * Optional orchestration config. MVP uses built-in parser rules and the default
 * drive-distance compile strategy; reserved for future locale/strategy overrides.
 */
export type ParseAndCompileConfig = {
  strategyId?: string;
};

export type MissionParseResult =
  | { ok: true; intent: DriveDistanceMissionIntent; sourceText: string }
  | { ok: false; issues: CompilerIssue[] };

export type MissionCompileResult =
  | {
      ok: true;
      script: ModuleScript;
      validationResult: Extract<ValidationResult, { ok: true }>;
      notes: CompilerNote[];
      strategy: CompileStrategy;
    }
  | {
      ok: false;
      issues: CompilerIssue[];
      notes: CompilerNote[];
      script?: ModuleScript;
      validationResult?: Extract<ValidationResult, { ok: false }>;
      strategy?: CompileStrategy;
    };

export type ParseAndCompileSuccess = {
  status: "success";
  sourceText: string;
  intent: DriveDistanceMissionIntent;
  script: ModuleScript;
  prettyScript: string;
  validationResult: Extract<ValidationResult, { ok: true }>;
  notes: CompilerNote[];
  strategy: CompileStrategy;
};

export type ParseAndCompileFailure = {
  status: "failed";
  sourceText: string;
  phase: ParseAndCompilePhase;
  issues: CompilerIssue[];
  notes: CompilerNote[];
  intent?: DriveDistanceMissionIntent;
  script?: ModuleScript;
  prettyScript?: string;
  validationResult?: ValidationResult;
  strategy?: CompileStrategy;
};

export type ParseAndCompileResult = ParseAndCompileSuccess | ParseAndCompileFailure;
