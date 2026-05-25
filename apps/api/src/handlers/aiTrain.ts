import { buildCheckpointId } from "@modubot/training";
import { ZodError } from "zod";

import type { Env } from "../config/env.js";
import {
  buildAiTrainResponseData,
  parseAiTrainRequest,
  resolveAiTrainMaxRuns,
  wrapAiTrainSuccess,
  type AiPolicyMetadata,
  type AiTrainResponseData,
} from "../contracts/aiApi.js";
import {
  PRODUCT_ERROR_CODES,
  buildInvalidRequestError,
  buildProductError,
  isProductSuccessResponse,
  mapZodErrorToProductIssues,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { executeTrainingRun, resolveTrainingLocalAiClient } from "./trainingRun.js";
import { resolveLocalAiControllerConfig } from "../services/localAiController.js";
import { resolveProductMissionText } from "../services/missionTarget.js";

async function readPolicyMetadata(
  client: ReturnType<typeof resolveTrainingLocalAiClient>,
): Promise<AiPolicyMetadata> {
  const metadata = await client.getMetadata();

  return {
    policyVersion: metadata.policyVersion,
    checkpointId: metadata.checkpointId ?? buildCheckpointId(metadata.policyVersion),
    ...(metadata.version !== undefined ? { controllerVersion: metadata.version } : {}),
    ...(metadata.activePolicyHeadId !== undefined
      ? { activePolicyHeadId: metadata.activePolicyHeadId }
      : {}),
  };
}

function resolveTrainUpdateApplied(localAi: unknown): boolean {
  if (typeof localAi !== "object" || localAi === null) {
    return false;
  }

  const learning = "learning" in localAi ? (localAi as { learning?: unknown }).learning : undefined;

  if (typeof learning === "object" && learning !== null && "trainUpdateApplied" in learning) {
    return (learning as { trainUpdateApplied: boolean }).trainUpdateApplied === true;
  }

  if ("trainUpdateStatus" in localAi) {
    const status = (localAi as { trainUpdateStatus: string }).trainUpdateStatus;
    return status === "accepted" || status === "accepted_stub";
  }

  return false;
}

/**
 * Product AI training pipeline:
 * multi-attempt loop with experience collection and controller /train.
 * AI-only — heuristic/bracket recovery remain internal safety mechanisms.
 */
export async function executeAiTrain(
  body: unknown,
  requestId: string,
  env: Env,
): Promise<ProductResponse<AiTrainResponseData>> {
  let request;

  try {
    request = parseAiTrainRequest(body);
  } catch (error) {
    if (error instanceof ZodError) {
      return buildInvalidRequestError(requestId, mapZodErrorToProductIssues(error));
    }

    throw error;
  }

  const client = resolveTrainingLocalAiClient(env);
  const available = await client.isAvailable();

  if (!available) {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.AI_CONTROLLER_UNAVAILABLE,
      message: "AI controller is unavailable. Train requires an active policy checkpoint.",
      details: {
        controllerUrl: resolveLocalAiControllerConfig(env).baseUrl,
        mode: "learning",
      },
    });
  }

  const policyBefore = await readPolicyMetadata(client);
  const missionText = resolveProductMissionText({
    missionText: request.missionText,
    ...(request.targetPoint !== undefined ? { targetPoint: request.targetPoint } : {}),
  });

  const trainingResponse = await executeTrainingRun(
    {
      missionText,
      ...(request.robotId !== undefined ? { robotId: request.robotId } : {}),
      ...(request.targetPoint !== undefined ? { targetPoint: request.targetPoint } : {}),
      maxRuns: resolveAiTrainMaxRuns(request.maxRuns),
      stopOnSuccess: request.stopOnSuccess,
      trainingStrategy: "local_ai",
      fallbackToHeuristic: true,
    },
    requestId,
    env,
  );

  if (!isProductSuccessResponse(trainingResponse)) {
    return trainingResponse;
  }

  const policyAfter = await readPolicyMetadata(client);
  const trainUpdateApplied = resolveTrainUpdateApplied(trainingResponse.data.localAi);

  return wrapAiTrainSuccess(
    buildAiTrainResponseData({
      training: trainingResponse.data,
      policyBefore,
      policyAfter,
      trainUpdateApplied,
    }),
    requestId,
  );
}
