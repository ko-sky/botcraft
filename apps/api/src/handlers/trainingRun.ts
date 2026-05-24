import { parseAndCompileMission } from "@modubot/compiler";
import { runDriveDistanceSimulation } from "@modubot/sim";
import {
  buildTrainingExperienceView,
  createDefaultTrainingConfig,
  createLocalAiControllerPatchStrategy,
  defaultInstructionPatchStrategy,
  runTrainingLoop,
  type LocalAiActiveCompatibility,
  type LocalAiCompatibility,
  type LocalAiControllerClient,
  type LocalAiFallbackCompatibility,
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
import { buildMvpWorldForMission, resolveMvpSimulationConfig } from "../services/mvpSimulation.js";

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
      patchStrategy: defaultInstructionPatchStrategy,
      localAi: { enabled: false, available: false, reason: "not_implemented" },
      usedLocalAi: false,
    };
  }

  const clientFactory =
    handlerDeps.createLocalAiControllerClient !== undefined
      ? () => handlerDeps.createLocalAiControllerClient!(params.env)
      : () => createLocalAiControllerClient(resolveLocalAiControllerConfig(params.env));

  const client = clientFactory();
  const available = await client.isAvailable();

  if (!available) {
    if (params.request.fallbackToHeuristic) {
      const localAi: LocalAiFallbackCompatibility = {
        enabled: true,
        available: false,
        reason: "unavailable",
        usedFallback: true,
      };

      return {
        ok: true,
        patchStrategy: defaultInstructionPatchStrategy,
        localAi,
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
    patchStrategy: createLocalAiControllerPatchStrategy({ client }),
    localAi: {
      enabled: true,
      available: true,
      trainingSteps: 0,
      policyVersion: 0,
      experiencesSubmitted: 0,
      trainUpdateStatus: "skipped",
    },
    client,
    usedLocalAi: true,
  };
}

async function submitLocalAiTraining(params: {
  client: LocalAiControllerClient;
  sessionId: string;
  loopResult: TrainingLoopResult;
  localAi: LocalAiActiveCompatibility;
}): Promise<LocalAiActiveCompatibility> {
  const experiences = buildTrainExperiences(params.sessionId, params.loopResult);

  if (experiences.length === 0) {
    return {
      ...params.localAi,
      experiencesSubmitted: 0,
      trainUpdateStatus: "skipped",
    };
  }

  try {
    const metadata = await params.client.getMetadata();
    const trainResult = await params.client.train(experiences);

    return {
      enabled: true,
      available: true,
      controllerVersion: metadata.version,
      trainingSteps: trainResult.trainingSteps,
      policyVersion: trainResult.policyVersion,
      experiencesSubmitted: experiences.length,
      trainUpdateStatus: trainResult.status,
    };
  } catch {
    const metadata = await params.client.getMetadata().catch(() => null);

    return {
      enabled: true,
      available: true,
      ...(metadata !== null ? { controllerVersion: metadata.version } : {}),
      trainingSteps: metadata?.trainingSteps ?? params.localAi.trainingSteps,
      policyVersion: metadata?.policyVersion ?? params.localAi.policyVersion,
      experiencesSubmitted: experiences.length,
      trainUpdateStatus: "failed",
    };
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

  const strategyResolution = await resolvePatchStrategy({ env, request, requestId });

  if (!strategyResolution.ok) {
    return strategyResolution.response;
  }

  let localAi = strategyResolution.localAi;

  const loopResult = await runTrainingLoop({
    initialScript: compiled.script,
    robot,
    intent: compiled.intent,
    config: trainingConfig,
    patchStrategy: strategyResolution.patchStrategy,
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

  if (
    strategyResolution.usedLocalAi &&
    strategyResolution.client !== undefined &&
    localAi.enabled &&
    localAi.available
  ) {
    localAi = await submitLocalAiTraining({
      client: strategyResolution.client,
      sessionId,
      loopResult,
      localAi,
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
