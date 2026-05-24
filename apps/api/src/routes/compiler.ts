import {
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simpleCarV1RobotDefinition,
  simulationResultSchema,
} from "@modubot/domain";
import { parseAndCompileMission } from "@modubot/compiler";
import { prettyPrintModuleCommand } from "@modubot/dsl";
import { runDriveDistanceSimulation } from "@modubot/sim";
import type { FastifyInstance } from "fastify";

/** Fixed mission text for diagnostic compiler smoke — no arbitrary user input. */
export const COMPILER_SMOKE_SOURCE_TEXT = "drive 10 meters" as const;

export type CompilerSmokeSimulationSummary = {
  diagnostic: true;
  note: string;
  status: "success" | "failed";
  targetDistanceMeters: number;
  actualDistanceMeters: number;
  errorMeters: number;
  durationMs: number;
  telemetrySamples: number;
  reason: string | null;
};

export type CompilerSmokeResponse = {
  diagnostic: true;
  note: string;
  sourceText: string;
  parseStatus: "success" | "failed";
  missionType?: string;
  scriptValidation: "ok" | "failed";
  prettyScript: string[];
  simulation?: CompilerSmokeSimulationSummary;
};

/**
 * Diagnostic smoke path:
 * fixed text → parseAndCompileMission → pretty-print → optional simulation summary.
 */
export function runCompilerSmoke(): CompilerSmokeResponse {
  const compiled = parseAndCompileMission(COMPILER_SMOKE_SOURCE_TEXT, simpleCarV1RobotDefinition);

  if (compiled.status === "failed") {
    return {
      diagnostic: true,
      note: "Diagnostic-only compiler smoke. Product routes: POST /mission/parse, /script/compile, /mission/run.",
      sourceText: compiled.sourceText,
      parseStatus: compiled.phase === "parse" ? "failed" : "success",
      scriptValidation: compiled.validationResult?.ok === false ? "failed" : "ok",
      prettyScript:
        compiled.script !== undefined ? compiled.script.commands.map(prettyPrintModuleCommand) : [],
    };
  }

  const output = runDriveDistanceSimulation({
    robot: simpleCarV1RobotDefinition,
    mission: compiled.intent,
    world: drive10mWorldDefinition,
    config: drive10mSimulationConfig,
    script: compiled.script,
  });

  simulationResultSchema.parse(output.result);

  return {
    diagnostic: true,
    note: "Diagnostic-only compiler smoke. Product routes: POST /mission/parse, /script/compile, /mission/run.",
    sourceText: compiled.sourceText,
    parseStatus: "success",
    missionType: compiled.intent.type,
    scriptValidation: "ok",
    prettyScript: compiled.script.commands.map(prettyPrintModuleCommand),
    simulation: {
      diagnostic: true,
      note: "Optional diagnostic simulation summary for compiled script — not a product run API.",
      status: output.result.status,
      targetDistanceMeters: output.result.targetDistanceMeters,
      actualDistanceMeters: output.result.actualDistanceMeters,
      errorMeters: output.result.errorMeters,
      durationMs: output.result.durationMs,
      telemetrySamples: output.telemetry.length,
      reason: output.reason ?? null,
    },
  };
}

export async function registerCompilerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/compiler/smoke", async () => runCompilerSmoke());
}
