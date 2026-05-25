import { buildCheckpointId } from "@modubot/training";

import type { Env } from "../config/env.js";
import {
  buildAiLearningResetResponseData,
  wrapAiLearningResetSuccess,
  type AiLearningResetResponseData,
} from "../contracts/aiApi.js";
import {
  PRODUCT_ERROR_CODES,
  buildProductError,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveTrainingLocalAiClient } from "./trainingRun.js";
import { resolveLocalAiControllerConfig } from "../services/localAiController.js";

/**
 * Archives the active policy checkpoint and resets the local AI controller to baseline.
 * Dev/local only — controller must have MODUBOT_ENABLE_DEV_RESET=true.
 */
export async function executeAiLearningReset(
  requestId: string,
  env: Env,
): Promise<ProductResponse<AiLearningResetResponseData>> {
  const client = resolveTrainingLocalAiClient(env);
  const available = await client.isAvailable();

  if (!available) {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.AI_CONTROLLER_UNAVAILABLE,
      message: "AI controller is unavailable. Reset requires an active controller.",
      details: {
        controllerUrl: resolveLocalAiControllerConfig(env).baseUrl,
      },
    });
  }

  let policyBefore;

  try {
    policyBefore = await client.getMetadata();
  } catch (error) {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.AI_CONTROLLER_UNAVAILABLE,
      message: error instanceof Error ? error.message : "Failed to read controller metadata.",
    });
  }

  try {
    const resetResult = await client.resetLearning();
    const policyAfter = await client.getMetadata();

    return wrapAiLearningResetSuccess(
      buildAiLearningResetResponseData({
        message: resetResult.message,
        policyBefore: {
          policyVersion: policyBefore.policyVersion,
          ...(policyBefore.checkpointId !== undefined
            ? { checkpointId: policyBefore.checkpointId }
            : { checkpointId: buildCheckpointId(policyBefore.policyVersion) }),
          ...(policyBefore.version !== undefined
            ? { controllerVersion: policyBefore.version }
            : {}),
          ...(policyBefore.activePolicyHeadId !== undefined
            ? { activePolicyHeadId: policyBefore.activePolicyHeadId }
            : {}),
        },
        policyAfter: {
          policyVersion: policyAfter.policyVersion,
          ...(policyAfter.checkpointId !== undefined
            ? { checkpointId: policyAfter.checkpointId }
            : { checkpointId: buildCheckpointId(policyAfter.policyVersion) }),
          ...(policyAfter.version !== undefined ? { controllerVersion: policyAfter.version } : {}),
          ...(policyAfter.activePolicyHeadId !== undefined
            ? { activePolicyHeadId: policyAfter.activePolicyHeadId }
            : {}),
        },
        checkpointArchived: resetResult.checkpointArchived,
        ...(resetResult.archivePath !== undefined && resetResult.archivePath !== null
          ? { archivePath: resetResult.archivePath }
          : {}),
        experienceLogEntryCount: resetResult.experienceLogEntryCount,
      }),
      requestId,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Learning reset failed.";

    if (message.includes("LEARNING_RESET_DISABLED")) {
      return buildProductError({
        requestId,
        code: PRODUCT_ERROR_CODES.AI_LEARNING_RESET_UNAVAILABLE,
        message:
          "Policy reset is disabled on the controller. Enable MODUBOT_ENABLE_DEV_RESET for local dev.",
        details: {
          controllerUrl: resolveLocalAiControllerConfig(env).baseUrl,
        },
      });
    }

    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.INTERNAL_ERROR,
      message,
    });
  }
}
