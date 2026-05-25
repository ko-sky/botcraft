import {
  computeReachPointPlan,
  isReachPointMissionIntent,
  type MissionIntent,
} from "@modubot/domain";
import {
  buildCheckpointId,
  buildLocalAiActiveSessionEvidence,
  buildLocalAiFallbackSessionEvidence,
  buildTrainingExperienceView,
  createDefaultTrainingConfig,
  createLocalAiControllerPatchStrategy,
  defaultInstructionPatchStrategy,
  resolvePatchStrategyForIntent,
  runTrainingLoop,
  type LocalAiActiveSessionEvidence,
  type LocalAiCompatibility,
  type LocalAiControllerClient,
  type LocalAiSafetyGuardEvidence,
  type TrainingLoopResult,
} from "@modubot/training";
import { ZodError } from "zod";

import type { Env } from "../config/env.js";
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
import {
  createLocalAiControllerClient,
  resolveLocalAiControllerConfig,
} from "../services/localAiController.js";
import { resolveMvpRobot } from "../services/mvpRobot.js";
import { compileProductMission } from "../services/missionTarget.js";
import { runProductSimulation } from "../services/runProductSimulation.js";

function resolveTrainingTargetDistance(intent: MissionIntent): number {
  if (isReachPointMissionIntent(intent)) {
    return computeReachPointPlan(intent).driveDistanceMeters;
  }

  return intent.distanceMeters;
}

export type TrainingRunHandlerDeps = {
  createLocalAiControllerClient?: (env: Env) => LocalAiControllerClient;
};

let handlerDeps: TrainingRunHandlerDeps = {};

/** Test hook — inject a mocked local AI controller client. */
export function setTrainingRunHandlerDeps(deps: TrainingRunHandlerDeps): void {
  handlerDeps = deps;
}

export function resetTrainingRunHandlerDeps(): void {
  handlerDeps = {};
}

export function resolveTrainingLocalAiClient(env: Env): LocalAiControllerClient {
  if (handlerDeps.createLocalAiControllerClient !== undefined) {
    return handlerDeps.createLocalAiControllerClient(env);
  }

  return createLocalAiControllerClient(resolveLocalAiControllerConfig(env));
}

function buildTrainExperiences(sessionId: string, loopResult: TrainingLoopResult) {
  const experienceView = buildTrainingExperienceView(loopResult);

  return experienceView.experiences.map((experience) => {
    const scaleFactor = experience.appliedPatch?.changes.find(
      (change) => change.scaleFactor,
    )?.scaleFactor;

    return {
      sessionId,
      runId: experience.outcomeRunId ?? experience.previousRunId ?? `${sessionId}-unknown`,
      reward: experience.reward.total,
      policyHeadId: "motor_duration_v1" as const,
      ...(scaleFactor !== undefined
        ? { heuristicScaleHint: scaleFactor, proposedScale: scaleFactor }
        : {}),
    };
  });
}

async function resolvePatchStrategy(params: {
  env: Env;
  request: ReturnType<typeof parseTrainingRunRequest>;
  requestId: string;
  intent: MissionIntent;
  safetyGuardEvents?: LocalAiSafetyGuardEvidence[];
}): Promise<
  | {
      ok: true;
      patchStrategy: typeof defaultInstructionPatchStrategy;
      localAi: LocalAiCompatibility;
      client?: LocalAiControllerClient;
      usedLocalAi: boolean;
    }
  | { ok: false; response: ProductResponse<TrainingRunResponseData> }
> {
  if (params.request.trainingStrategy === "heuristic") {
    return {
      ok: true,
      patchStrategy: resolvePatchStrategyForIntent(params.intent),
      localAi: { enabled: false, available: false, reason: "not_implemented" },
      usedLocalAi: false,
    };
  }

  const client = resolveTrainingLocalAiClient(params.env);
  const available = await client.isAvailable();

  if (!available) {
    if (params.request.fallbackToHeuristic) {
      return {
        ok: true,
        patchStrategy: resolvePatchStrategyForIntent(params.intent),
        localAi: buildLocalAiFallbackSessionEvidence(),
        usedLocalAi: false,
      };
    }

    return {
      ok: false,
      response: buildProductError({
        requestId: params.requestId,
        code: PRODUCT_ERROR_CODES.LOCAL_AI_UNAVAILABLE,
        message: "Local AI controller is unavailable.",
        details: {
          trainingStrategy: "local_ai",
          fallbackToHeuristic: false,
          controllerUrl: resolveLocalAiControllerConfig(params.env).baseUrl,
        },
      }),
    };
  }

  return {
    ok: true,
    patchStrategy: createLocalAiControllerPatchStrategy({
      client,
      physicalGuard: {
        fallbackToHeuristic: params.request.fallbackToHeuristic,
        ...(params.safetyGuardEvents !== undefined
          ? { safetyGuardEvents: params.safetyGuardEvents }
          : {}),
      },
    }),
    localAi: { enabled: false, available: false, reason: "not_implemented" },
    client,
    usedLocalAi: true,
  };
}

async function submitLocalAiTraining(params: {
  client: LocalAiControllerClient;
  sessionId: string;
  loopResult: TrainingLoopResult;
  safetyGuard?: LocalAiSafetyGuardEvidence;
}): Promise<LocalAiActiveSessionEvidence> {
  const experiences = buildTrainExperiences(params.sessionId, params.loopResult);
  const metadataBefore = await params.client.getMetadata();
  const policyVersionBefore = metadataBefore.policyVersion;
  const checkpointIdBefore = metadataBefore.checkpointId ?? buildCheckpointId(policyVersionBefore);
  const activePolicyHeadId = metadataBefore.activePolicyHeadId ?? "motor_duration_v1";

  if (experiences.length === 0) {
    return buildLocalAiActiveSessionEvidence({
      controllerVersion: metadataBefore.version,
      activePolicyHeadId,
      policyVersionBefore,
      checkpointIdBefore,
      experiencesSubmitted: 0,
      trainCalled: false,
      ...(params.safetyGuard !== undefined ? { safetyGuard: params.safetyGuard } : {}),
    });
  }

  try {
    const trainResult = await params.client.train(experiences);

    return buildLocalAiActiveSessionEvidence({
      controllerVersion: metadataBefore.version,
      activePolicyHeadId,
      policyVersionBefore,
      checkpointIdBefore,
      experiencesSubmitted: experiences.length,
      trainResult,
      trainCalled: true,
      ...(params.safetyGuard !== undefined ? { safetyGuard: params.safetyGuard } : {}),
    });
  } catch {
    return buildLocalAiActiveSessionEvidence({
      controllerVersion: metadataBefore.version,
      activePolicyHeadId,
      policyVersionBefore,
      checkpointIdBefore,
      experiencesSubmitted: experiences.length,
      trainCalled: true,
      trainFailed: true,
      ...(params.safetyGuard !== undefined ? { safetyGuard: params.safetyGuard } : {}),
    });
  }
}

/**
 * Product training pipeline:
 * mission text → parse → compile → training loop (simulate → score → patch → repeat).
 */
export async function executeTrainingRun(
  body: unknown,
  requestId: string,
  env: Env,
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
  const compiled = compileProductMission({
    missionText: request.missionText,
    robot,
    ...(request.targetPoint !== undefined ? { targetPoint: request.targetPoint } : {}),
  });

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
    targetDistanceMeters: resolveTrainingTargetDistance(compiled.intent),
    toleranceMeters: compiled.intent.toleranceMeters,
    maxRuns,
    stopOnSuccess: request.stopOnSuccess,
  });

  const safetyGuardEvents: LocalAiSafetyGuardEvidence[] = [];
  const strategyResolution = await resolvePatchStrategy({
    env,
    request,
    requestId,
    intent: compiled.intent,
    safetyGuardEvents,
  });

  if (!strategyResolution.ok) {
    return strategyResolution.response;
  }

  let localAi:
    | LocalAiCompatibility
    | LocalAiActiveSessionEvidence
    | ReturnType<typeof buildLocalAiFallbackSessionEvidence> = strategyResolution.localAi;

  const loopResult = await runTrainingLoop({
    initialScript: compiled.script,
    robot,
    intent: compiled.intent,
    config: trainingConfig,
    patchStrategy: strategyResolution.patchStrategy,
    runSimulation: (script) => {
      const output = runProductSimulation({
        robot,
        intent: compiled.intent,
        script,
      });

      return {
        result: output.result,
        reason: output.reason ?? null,
      };
    },
  });

  if (strategyResolution.usedLocalAi && strategyResolution.client !== undefined) {
    const lastSafetyGuard = safetyGuardEvents.at(-1);
    localAi = await submitLocalAiTraining({
      client: strategyResolution.client,
      sessionId,
      loopResult,
      ...(lastSafetyGuard !== undefined ? { safetyGuard: lastSafetyGuard } : {}),
    });
  }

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
        trainingStrategy: request.trainingStrategy,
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
      localAi,
      ...(request.robotId !== undefined ? { robotId: request.robotId } : {}),
    }),
    requestId,
  );
}
