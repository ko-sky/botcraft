import { parseAndCompileMission } from "@modubot/compiler";
import { runDriveDistanceSimulation } from "@modubot/sim";
import { createDefaultTrainingConfig, runTrainingLoop } from "@modubot/training";
import { ZodError } from "zod";

import { PRODUCT_PIPELINE_PHASE_LABELS } from "../contracts/productApi.js";
import {
  buildTrainingRunResponseData,
  parseTrainingRunRequest,
  resolveTrainingMaxRuns,
  wrapTrainingRunSuccess,
  type TrainingRunResponseData,
} from "../contracts/trainingApi.js";
import {
  PRODUCT_ERROR_CODES,
  buildInvalidRequestError,
  buildPipelineError,
  buildProductError,
  mapCompilerIssueToProductIssue,
  mapZodErrorToProductIssues,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveMvpRobot } from "../services/mvpRobot.js";
import { buildMvpWorldForMission, resolveMvpSimulationConfig } from "../services/mvpSimulation.js";

/**
 * Product training pipeline:
 * mission text → parse → compile → training loop (simulate → score → patch → repeat).
 */
export async function executeTrainingRun(
  body: unknown,
  requestId: string,
): Promise<ProductResponse<TrainingRunResponseData>> {
  let request;

  try {
    request = parseTrainingRunRequest(body);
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

  const sessionId = `train-${requestId}`;
  const maxRuns = resolveTrainingMaxRuns(request.maxRuns);
  const trainingConfig = createDefaultTrainingConfig({
    sessionId,
    robotId: robot.robotId,
    sourceText: compiled.sourceText,
    targetDistanceMeters: compiled.intent.distanceMeters,
    toleranceMeters: compiled.intent.toleranceMeters,
    maxRuns,
  });

  const loopResult = await runTrainingLoop({
    initialScript: compiled.script,
    robot,
    intent: compiled.intent,
    config: trainingConfig,
    runSimulation: (script) => {
      const output = runDriveDistanceSimulation({
        robot,
        mission: compiled.intent,
        world: buildMvpWorldForMission(compiled.intent),
        config: resolveMvpSimulationConfig(),
        script,
      });

      return {
        result: output.result,
        reason: output.reason ?? null,
      };
    },
  });

  if (loopResult.session.runs.length === 0) {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.TRAINING_FAILED,
      message: loopResult.stopMessage,
      issues: loopResult.session.issues.map((issue) => ({
        code: issue.code,
        message: issue.message,
        ...(issue.path !== undefined ? { path: issue.path } : {}),
      })),
      details: {
        sessionId,
        stopReason: loopResult.stopReason,
        sourceText: compiled.sourceText,
      },
    });
  }

  return wrapTrainingRunSuccess(
    buildTrainingRunResponseData({
      sessionId,
      sourceText: compiled.sourceText,
      intent: compiled.intent,
      initialScript: compiled.script,
      loopResult,
      prettyScript: compiled.prettyScript,
      compileNotes: compiled.notes,
      strategy: compiled.strategy,
      ...(request.robotId !== undefined ? { robotId: request.robotId } : {}),
    }),
    requestId,
  );
}
