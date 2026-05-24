import type { DriveDistanceMissionIntent } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";
import type { RobotDefinition } from "@modubot/domain";

import { parseAndCompileMission } from "@modubot/compiler";
import { runDriveDistanceSimulation } from "@modubot/sim";
import {
  buildCheckpointId,
  createLocalAiControllerPatchStrategy,
  buildTrainingRun,
  type LocalAiSafetyGuardEvidence,
} from "@modubot/training";
import { ZodError } from "zod";

import type { Env } from "../config/env.js";
import {
  buildAiRunResponseData,
  parseAiRunRequest,
  wrapAiRunSuccess,
  type AiPolicyMetadata,
  type AiRunResponseData,
} from "../contracts/aiApi.js";
import { PRODUCT_PIPELINE_PHASE_LABELS } from "../contracts/productApi.js";
import {
  PRODUCT_ERROR_CODES,
  buildInvalidRequestError,
  buildPipelineError,
  buildProductError,
  mapCompilerIssueToProductIssue,
  mapZodErrorToProductIssues,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveTrainingLocalAiClient } from "./trainingRun.js";
import { resolveLocalAiControllerConfig } from "../services/localAiController.js";
import { resolveMvpRobot } from "../services/mvpRobot.js";
import { resolveProductMissionText } from "../services/missionTarget.js";
import { buildMvpWorldForMission, resolveMvpSimulationConfig } from "../services/mvpSimulation.js";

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

function runMvpSimulation(params: {
  robot: RobotDefinition;
  intent: DriveDistanceMissionIntent;
  script: ModuleScript;
}) {
  return runDriveDistanceSimulation({
    robot: params.robot,
    mission: params.intent,
    world: buildMvpWorldForMission(params.intent),
    config: resolveMvpSimulationConfig(),
    script: params.script,
  });
}

/**
 * Product AI inference pipeline:
 * compile → controller suggest → validate patch → single simulation attempt.
 * Does not call controller /train or submit experiences.
 */
export async function executeAiRun(
  body: unknown,
  requestId: string,
  env: Env,
): Promise<ProductResponse<AiRunResponseData>> {
  let request;

  try {
    request = parseAiRunRequest(body);
  } catch (error) {
    if (error instanceof ZodError) {
      return buildInvalidRequestError(requestId, mapZodErrorToProductIssues(error));
    }

    throw error;
  }

  const robot = resolveMvpRobot(request.robotId);
  const missionText = resolveProductMissionText({
    missionText: request.missionText,
    ...(request.targetPoint !== undefined ? { targetPoint: request.targetPoint } : {}),
  });
  const compiled = parseAndCompileMission(missionText, robot);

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

  const client = resolveTrainingLocalAiClient(env);
  const available = await client.isAvailable();

  if (!available) {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.AI_CONTROLLER_UNAVAILABLE,
      message: "AI controller is unavailable. Run requires an active policy checkpoint.",
      details: {
        controllerUrl: resolveLocalAiControllerConfig(env).baseUrl,
        mode: "inference",
      },
    });
  }

  const policyBefore = await readPolicyMetadata(client);
  const sessionId = `ai-run-${requestId}`;
  const safetyGuardEvents: LocalAiSafetyGuardEvidence[] = [];

  const baselineOutput = runMvpSimulation({
    robot,
    intent: compiled.intent,
    script: compiled.script,
  });

  const baselineRun = buildTrainingRun({
    runId: `${sessionId}-context`,
    runIndex: 0,
    scriptVersion: compiled.script.version,
    script: compiled.script,
    result: baselineOutput.result,
    targetDistanceMeters: compiled.intent.distanceMeters,
    toleranceMeters: compiled.intent.toleranceMeters,
    reason: baselineOutput.reason ?? null,
  });

  const patchStrategy = createLocalAiControllerPatchStrategy({
    client,
    inferenceOnly: true,
    physicalGuard: {
      fallbackToHeuristic: true,
      safetyGuardEvents,
    },
  });

  const patchResult = await patchStrategy.proposePatch({
    script: compiled.script,
    metrics: baselineRun.metrics,
    robot,
    patchSequence: 1,
    session: {
      sessionId,
      sourceText: compiled.sourceText,
      intent: compiled.intent,
      initialScript: compiled.script,
      latestRun: baselineRun,
      runs: [baselineRun],
      appliedInstructionPatches: [],
      maxRuns: 1,
    },
  });

  if (patchResult.status === "rejected") {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.AI_PROPOSAL_REJECTED,
      message: patchResult.patchReason,
      issues: patchResult.issues.map((issue) => ({
        code: issue.code,
        message: issue.message,
        ...(issue.path !== undefined ? { path: issue.path } : {}),
      })),
      details: {
        mode: "inference",
        patchSource: patchResult.patchSource,
      },
    });
  }

  const executionScript =
    patchResult.status === "patched" ? patchResult.patchedScript : compiled.script;

  const needsExecutionSim =
    patchResult.status === "patched" && executionScript.version !== compiled.script.version;

  const attemptOutput = needsExecutionSim
    ? runMvpSimulation({ robot, intent: compiled.intent, script: executionScript })
    : baselineOutput;

  const attempt = buildTrainingRun({
    runId: `${sessionId}-attempt`,
    runIndex: 0,
    scriptVersion: executionScript.version,
    script: executionScript,
    result: attemptOutput.result,
    targetDistanceMeters: compiled.intent.distanceMeters,
    toleranceMeters: compiled.intent.toleranceMeters,
    reason: attemptOutput.reason ?? null,
  });

  const policyAfter = await readPolicyMetadata(client);

  const safetyGuard = safetyGuardEvents.at(-1);
  const safetyRecovery =
    safetyGuard?.action === "fallback_to_heuristic"
      ? {
          applied: true,
          label: "AI run — safety recovery adjusted patch",
        }
      : { applied: false };

  return wrapAiRunSuccess(
    buildAiRunResponseData({
      sourceText: compiled.sourceText,
      intent: compiled.intent,
      initialScript: compiled.script,
      executionScript,
      prettyScript: compiled.prettyScript,
      compileNotes: compiled.notes,
      strategy: compiled.strategy,
      attempt,
      policyBefore,
      policyAfter,
      instructionPatch: patchResult.status === "patched" ? patchResult.instructionPatch : null,
      safetyRecovery,
      ...(request.robotId !== undefined ? { robotId: request.robotId } : {}),
    }),
    requestId,
  );
}
