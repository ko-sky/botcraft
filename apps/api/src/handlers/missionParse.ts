import { parseMissionText } from "@modubot/compiler";
import { ZodError } from "zod";

import {
  PRODUCT_PIPELINE_PHASE_LABELS,
  buildMissionParseResponseData,
  parseMissionParseRequest,
  wrapMissionParseSuccess,
  type MissionParseResponseData,
} from "../contracts/productApi.js";
import {
  buildInvalidRequestError,
  buildPipelineError,
  mapCompilerIssueToProductIssue,
  mapZodErrorToProductIssues,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveMvpRobot } from "../services/mvpRobot.js";

export function executeMissionParse(
  body: unknown,
  requestId: string,
): ProductResponse<MissionParseResponseData> {
  let request;

  try {
    request = parseMissionParseRequest(body);
  } catch (error) {
    if (error instanceof ZodError) {
      return buildInvalidRequestError(requestId, mapZodErrorToProductIssues(error));
    }

    throw error;
  }

  resolveMvpRobot(request.robotId);

  const parsed = parseMissionText(request.missionText);

  if (!parsed.ok) {
    return buildPipelineError({
      requestId,
      phase: "parse",
      message: PRODUCT_PIPELINE_PHASE_LABELS.parse,
      issues: parsed.issues.map(mapCompilerIssueToProductIssue),
      details: { sourceText: request.missionText.trim().replace(/\s+/g, " ") },
    });
  }

  return wrapMissionParseSuccess(
    buildMissionParseResponseData({
      sourceText: parsed.sourceText,
      intent: parsed.intent,
      ...(request.robotId !== undefined ? { robotId: request.robotId } : {}),
    }),
    requestId,
  );
}
