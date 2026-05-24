import { validateModuleScript } from "@modubot/dsl";
import { runDriveDistanceSimulation } from "@modubot/sim";
import { ZodError } from "zod";

import {
  PRODUCT_PIPELINE_PHASE_LABELS,
  buildSimulationOutcome,
  buildSimulationRunResponseData,
  parseSimulationRunRequest,
  wrapSimulationRunSuccess,
  type SimulationRunResponseData,
} from "../contracts/productApi.js";
import {
  buildInvalidRequestError,
  buildPipelineError,
  mapValidationIssueToProductIssue,
  mapZodErrorToProductIssues,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveMvpRobot } from "../services/mvpRobot.js";
import { buildMvpWorldForMission, resolveMvpSimulationConfig } from "../services/mvpSimulation.js";

export function executeSimulationRun(
  body: unknown,
  requestId: string,
): ProductResponse<SimulationRunResponseData> {
  let request;

  try {
    request = parseSimulationRunRequest(body);
  } catch (error) {
    if (error instanceof ZodError) {
      return buildInvalidRequestError(requestId, mapZodErrorToProductIssues(error));
    }

    throw error;
  }

  const robot = resolveMvpRobot(request.robotId);
  const validation = validateModuleScript(request.script, robot);

  if (!validation.ok) {
    return buildPipelineError({
      requestId,
      phase: "validate",
      message: PRODUCT_PIPELINE_PHASE_LABELS.validate,
      issues: validation.issues.map(mapValidationIssueToProductIssue),
    });
  }

  try {
    const output = runDriveDistanceSimulation({
      robot,
      mission: request.intent,
      world: buildMvpWorldForMission(request.intent),
      config: resolveMvpSimulationConfig(),
      script: request.script,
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

    return wrapSimulationRunSuccess(
      buildSimulationRunResponseData({
        intent: request.intent,
        script: request.script,
        simulation,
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
    });
  }
}
