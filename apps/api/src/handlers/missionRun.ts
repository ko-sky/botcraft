import { parseAndCompileMission } from "@modubot/compiler";
import { runDriveDistanceSimulation } from "@modubot/sim";
import { ZodError } from "zod";

import {
  PRODUCT_PIPELINE_PHASE_LABELS,
  buildMissionRunPipeline,
  buildMissionRunResponseData,
  buildSimulationOutcome,
  parseMissionRunRequest,
  wrapMissionRunSuccess,
  type MissionRunResponseData,
} from "../contracts/productApi.js";
import {
  buildInvalidRequestError,
  buildPipelineError,
  mapCompilerIssueToProductIssue,
  mapZodErrorToProductIssues,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveMvpRobot } from "../services/mvpRobot.js";
import { buildMvpWorldForMission, resolveMvpSimulationConfig } from "../services/mvpSimulation.js";

/**
 * Consolidated mission pipeline:
 * mission text → parse → compile → validate → simulate.
 *
 * Orchestration only — delegates to @modubot/compiler and @modubot/sim.
 */
export function executeMissionRun(
  body: unknown,
  requestId: string,
): ProductResponse<MissionRunResponseData> {
  let request;

  try {
    request = parseMissionRunRequest(body);
  } catch (error) {
    if (error instanceof ZodError) {
      return buildInvalidRequestError(requestId, mapZodErrorToProductIssues(error));
    }

    throw error;
  }

  const robot = resolveMvpRobot(request.robotId);
  const compiled = parseAndCompileMission(request.missionText, robot);

  if (compiled.status === "failed") {
    return buildPipelineError({
      requestId,
      phase: compiled.phase,
      message: PRODUCT_PIPELINE_PHASE_LABELS[compiled.phase],
      issues: compiled.issues.map(mapCompilerIssueToProductIssue),
      details: {
        sourceText: compiled.sourceText,
        ...(compiled.intent !== undefined ? { intent: compiled.intent } : {}),
        ...(compiled.script !== undefined ? { script: compiled.script } : {}),
      },
    });
  }

  try {
    const output = runDriveDistanceSimulation({
      robot,
      mission: compiled.intent,
      world: buildMvpWorldForMission(compiled.intent),
      config: resolveMvpSimulationConfig(),
      script: compiled.script,
    });

    const simulation = buildSimulationOutcome({
      result: output.result,
      telemetry: output.telemetry,
      toleranceMeters: output.toleranceMeters,
      batteryUsedPercent: output.batteryUsedPercent,
      ...(output.reason !== undefined ? { reason: output.reason } : {}),
      ...(request.includeTelemetry !== undefined
        ? { includeTelemetry: request.includeTelemetry }
        : {}),
    });

    return wrapMissionRunSuccess(
      buildMissionRunResponseData({
        sourceText: compiled.sourceText,
        intent: compiled.intent,
        script: compiled.script,
        prettyScript: compiled.prettyScript,
        compileNotes: compiled.notes,
        strategy: compiled.strategy,
        simulation,
        pipeline: buildMissionRunPipeline(output.result.status),
        ...(request.robotId !== undefined ? { robotId: request.robotId } : {}),
      }),
      requestId,
    );
  } catch (error) {
    return buildPipelineError({
      requestId,
      phase: "simulate",
      message: PRODUCT_PIPELINE_PHASE_LABELS.simulate,
      issues: [
        {
          code: "SIMULATION_EXECUTION_FAILED",
          message: error instanceof Error ? error.message : "Simulation execution failed.",
        },
      ],
      details: {
        sourceText: compiled.sourceText,
        intent: compiled.intent,
        script: compiled.script,
      },
    });
  }
}
