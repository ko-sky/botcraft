import { MISSION_COMPILE_CODES, compileMissionIntent, type CompilerIssue } from "@modubot/compiler";
import { prettyPrintModuleScript } from "@modubot/dsl";
import { ZodError } from "zod";

import {
  PRODUCT_PIPELINE_PHASE_LABELS,
  buildScriptCompileResponseData,
  parseScriptCompileRequest,
  wrapScriptCompileSuccess,
  type ScriptCompileResponseData,
} from "../contracts/productApi.js";
import {
  buildInvalidRequestError,
  buildPipelineError,
  mapCompilerIssueToProductIssue,
  mapZodErrorToProductIssues,
  type ProductPipelinePhase,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveMvpRobot } from "../services/mvpRobot.js";

function compileFailurePhase(
  issues: CompilerIssue[],
): Exclude<ProductPipelinePhase, "parse" | "simulate"> {
  if (
    issues.some((issue) => issue.code.startsWith(`${MISSION_COMPILE_CODES.VALIDATION_FAILED}:`))
  ) {
    return "validate";
  }

  return "compile";
}

export function executeScriptCompile(
  body: unknown,
  requestId: string,
): ProductResponse<ScriptCompileResponseData> {
  let request;

  try {
    request = parseScriptCompileRequest(body);
  } catch (error) {
    if (error instanceof ZodError) {
      return buildInvalidRequestError(requestId, mapZodErrorToProductIssues(error));
    }

    throw error;
  }

  const robot = resolveMvpRobot(request.robotId);
  const compiled = compileMissionIntent(request.intent, robot);

  if (!compiled.ok) {
    const phase = compileFailurePhase(compiled.issues);

    return buildPipelineError({
      requestId,
      phase,
      message: PRODUCT_PIPELINE_PHASE_LABELS[phase],
      issues: compiled.issues.map(mapCompilerIssueToProductIssue),
    });
  }

  return wrapScriptCompileSuccess(
    buildScriptCompileResponseData({
      intent: request.intent,
      script: compiled.script,
      prettyScript: prettyPrintModuleScript(compiled.script),
      notes: compiled.notes,
      strategy: compiled.strategy,
      ...(request.robotId !== undefined ? { robotId: request.robotId } : {}),
    }),
    requestId,
  );
}
