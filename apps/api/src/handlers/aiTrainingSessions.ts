import type { TrainingRun } from "@modubot/training";
import { z, ZodError } from "zod";

import type { Env } from "../config/env.js";
import type { AiPolicyMetadata, AiTargetPoint, AiTrainResponseData } from "../contracts/aiApi.js";
import {
  PRODUCT_ERROR_CODES,
  buildInvalidRequestError,
  buildProductError,
  buildProductSuccess,
  isProductSuccessResponse,
  mapZodErrorToProductIssues,
  type ProductErrorResponse,
  type ProductResponse,
} from "../contracts/productErrors.js";
import { resolveProductMissionText } from "../services/missionTarget.js";
import { executeAiTrain } from "./aiTrain.js";

const TRAINING_BUDGETS = [50, 100, 300] as const;
const TRAINING_BATCH_SIZES = [5, 10, 20] as const;

const aiTrainingSessionStartRequestSchema = z.object({
  missionText: z.string().min(1),
  targetPoint: z.object({ x: z.number(), y: z.number() }),
  totalAttempts: z
    .number()
    .int()
    .refine((value) => TRAINING_BUDGETS.includes(value as never), {
      message: "Training budget must be one of 50, 100, or 300 attempts.",
    }),
  batchSize: z
    .number()
    .int()
    .refine((value) => TRAINING_BATCH_SIZES.includes(value as never), {
      message: "Batch size must be one of 5, 10, or 20 attempts.",
    }),
  stopOnSuccess: z.boolean().optional().default(true),
  continueAfterSuccess: z.boolean().optional().default(false),
});

type AiTrainingSessionStartRequest = z.infer<typeof aiTrainingSessionStartRequestSchema>;

export type AiTrainingSessionStatus =
  | "idle"
  | "running"
  | "completed"
  | "stopped"
  | "failed"
  | "success";

export type AiTrainingAttemptRecord = TrainingRun & {
  batchNumber: number;
  policyVersionUsed: number;
  patchedPhase?: string;
  patchReason?: string;
  safetyRecoveryUsed: boolean;
};

export type AiTrainingPolicyUpdateEvent = {
  batchNumber: number;
  attemptsInBatch: number;
  firstAttemptNumber: number;
  lastAttemptNumber: number;
  policyBefore: AiPolicyMetadata;
  policyAfter: AiPolicyMetadata;
  rewardMean: number;
  loss: number | null;
  checkpointId: string;
  experiencesSubmitted: number;
  trainAccepted: boolean;
  trainUpdateApplied: boolean;
};

export type AiTrainingLearningEvidence = {
  experiencesSubmitted: number;
  updateBatchCount: number;
  trainAcceptedCount: number;
  trainUpdateApplied: boolean;
  bestCameFromSafetyRecovery: boolean;
};

export type AiTrainingSessionSnapshot = {
  sessionId: string;
  targetPoint: AiTargetPoint;
  startPose: { x: number; y: number; headingRad: number };
  totalAttemptBudget: number;
  batchSize: number;
  currentAttemptIndex: number;
  status: AiTrainingSessionStatus;
  attempts: AiTrainingAttemptRecord[];
  currentAttempt: AiTrainingAttemptRecord | null;
  bestAttempt: AiTrainingAttemptRecord | null;
  bestAttemptId: string | null;
  policyBefore: AiPolicyMetadata | null;
  policyAfter: AiPolicyMetadata | null;
  policyUpdateEvents: AiTrainingPolicyUpdateEvent[];
  learningEvidence: AiTrainingLearningEvidence;
  stopReason: string | null;
  stopMessage: string | null;
  error: ProductErrorResponse["error"] | null;
  stopOnSuccess: boolean;
  continueAfterSuccess: boolean;
  createdAt: string;
  updatedAt: string;
};

type MutableAiTrainingSession = AiTrainingSessionSnapshot & {
  missionText: string;
  effectiveMissionText: string;
  stopRequested: boolean;
  runningPromise: Promise<void> | null;
};

const sessions = new Map<string, MutableAiTrainingSession>();

function nowIso(): string {
  return new Date().toISOString();
}

function createSessionId(requestId: string): string {
  return `ai-train-session-${requestId}`;
}

function getFinalDistanceToTarget(run: TrainingRun): number {
  return (
    run.metrics.reachPoint?.finalDistanceToTargetMeters ??
    run.metrics.distanceToTargetMeters ??
    run.metrics.absoluteDistanceErrorMeters
  );
}

function isBetterByFinalDistance(candidate: TrainingRun, incumbent: TrainingRun | null): boolean {
  if (incumbent === null) {
    return true;
  }

  const candidateDistance = getFinalDistanceToTarget(candidate);
  const incumbentDistance = getFinalDistanceToTarget(incumbent);

  if (candidateDistance !== incumbentDistance) {
    return candidateDistance < incumbentDistance;
  }

  return candidate.runIndex < incumbent.runIndex;
}

function isInsideSuccessRadius(run: TrainingRun): boolean {
  return getFinalDistanceToTarget(run) <= run.metrics.toleranceMeters;
}

function resolveExperiencesSubmitted(data: AiTrainResponseData): number {
  if ("experiencesSubmitted" in data.localAi) {
    return data.localAi.experiencesSubmitted;
  }

  return 0;
}

function resolveRewardMean(data: AiTrainResponseData): number {
  if (
    data.localAi.enabled &&
    data.localAi.available &&
    data.localAi.learning?.rewardMean !== undefined
  ) {
    return data.localAi.learning.rewardMean;
  }

  const rewards = data.runs.map((run) => run.score.value);
  if (rewards.length === 0) {
    return 0;
  }

  return rewards.reduce((total, reward) => total + reward, 0) / rewards.length;
}

function resolveLoss(data: AiTrainResponseData): number | null {
  if (data.localAi.enabled && data.localAi.available) {
    return data.localAi.learning?.lossValue ?? null;
  }

  return null;
}

function resolveTrainAccepted(data: AiTrainResponseData): boolean {
  if (!data.localAi.enabled || !data.localAi.available) {
    return false;
  }

  return (
    data.localAi.trainUpdateStatus === "accepted" ||
    data.localAi.trainUpdateStatus === "accepted_stub"
  );
}

function resolveSafetyRecoveryUsed(data: AiTrainResponseData): boolean {
  return (
    data.localAi.enabled &&
    data.localAi.available &&
    data.localAi.safetyGuard?.action === "fallback_to_heuristic"
  );
}

function reindexAttempt(params: {
  run: TrainingRun;
  sessionId: string;
  globalIndex: number;
  batchNumber: number;
  policyVersionUsed: number;
  data: AiTrainResponseData;
}): AiTrainingAttemptRecord {
  const patch = params.data.appliedInstructionPatches[params.run.runIndex - 1];

  return {
    ...params.run,
    runId: `${params.sessionId}-attempt-${params.globalIndex}`,
    runIndex: params.globalIndex,
    batchNumber: params.batchNumber,
    policyVersionUsed: params.policyVersionUsed,
    safetyRecoveryUsed: resolveSafetyRecoveryUsed(params.data),
    ...(patch?.phaseEvidence?.patchedPhase !== undefined
      ? { patchedPhase: patch.phaseEvidence.patchedPhase }
      : {}),
    ...(patch?.rationale !== undefined ? { patchReason: patch.rationale } : {}),
  };
}

function updateLearningEvidence(session: MutableAiTrainingSession): void {
  const experiencesSubmitted = session.policyUpdateEvents.reduce(
    (total, event) => total + event.experiencesSubmitted,
    0,
  );
  const trainAcceptedCount = session.policyUpdateEvents.filter(
    (event) => event.trainAccepted,
  ).length;
  const bestCameFromSafetyRecovery = session.bestAttempt?.safetyRecoveryUsed ?? false;

  session.learningEvidence = {
    experiencesSubmitted,
    updateBatchCount: session.policyUpdateEvents.length,
    trainAcceptedCount,
    trainUpdateApplied: session.policyUpdateEvents.some((event) => event.trainUpdateApplied),
    bestCameFromSafetyRecovery,
  };
}

function snapshotSession(session: MutableAiTrainingSession): AiTrainingSessionSnapshot {
  return {
    sessionId: session.sessionId,
    targetPoint: session.targetPoint,
    startPose: session.startPose,
    totalAttemptBudget: session.totalAttemptBudget,
    batchSize: session.batchSize,
    currentAttemptIndex: session.currentAttemptIndex,
    status: session.status,
    attempts: session.attempts,
    currentAttempt: session.currentAttempt,
    bestAttempt: session.bestAttempt,
    bestAttemptId: session.bestAttemptId,
    policyBefore: session.policyBefore,
    policyAfter: session.policyAfter,
    policyUpdateEvents: session.policyUpdateEvents,
    learningEvidence: session.learningEvidence,
    stopReason: session.stopReason,
    stopMessage: session.stopMessage,
    error: session.error,
    stopOnSuccess: session.stopOnSuccess,
    continueAfterSuccess: session.continueAfterSuccess,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

async function runTrainingSession(session: MutableAiTrainingSession, env: Env): Promise<void> {
  try {
    while (
      !session.stopRequested &&
      session.attempts.length < session.totalAttemptBudget &&
      session.status === "running"
    ) {
      const remaining = session.totalAttemptBudget - session.attempts.length;
      const batchSize = Math.min(session.batchSize, remaining);
      const batchNumber = session.policyUpdateEvents.length + 1;
      const batchRequestId = `${session.sessionId}-batch-${batchNumber}`;

      const batchResponse = await executeAiTrain(
        {
          missionText: session.effectiveMissionText,
          targetPoint: session.targetPoint,
          maxRuns: batchSize,
          stopOnSuccess: session.stopOnSuccess && !session.continueAfterSuccess,
        },
        batchRequestId,
        env,
      );

      if (!isProductSuccessResponse(batchResponse)) {
        session.status = "failed";
        session.stopReason = "batch_failed";
        session.stopMessage = batchResponse.error.message;
        session.error = batchResponse.error;
        session.updatedAt = nowIso();
        break;
      }

      const batchData = batchResponse.data;
      const firstAttemptNumber = session.attempts.length + 1;
      const policyVersionUsed = batchData.policy.before.policyVersion;
      const batchAttempts = batchData.runs.map((run, index) =>
        reindexAttempt({
          run,
          sessionId: session.sessionId,
          globalIndex: session.attempts.length + index,
          batchNumber,
          policyVersionUsed,
          data: batchData,
        }),
      );

      if (session.policyBefore === null) {
        session.policyBefore = batchData.policy.before;
      }

      for (const attempt of batchAttempts) {
        session.attempts.push(attempt);
        session.currentAttempt = attempt;
        session.currentAttemptIndex = session.attempts.length;

        if (isBetterByFinalDistance(attempt, session.bestAttempt)) {
          session.bestAttempt = attempt;
          session.bestAttemptId = attempt.runId;
        }
      }

      session.policyAfter = batchData.policy.after;
      session.policyUpdateEvents.push({
        batchNumber,
        attemptsInBatch: batchAttempts.length,
        firstAttemptNumber,
        lastAttemptNumber: session.attempts.length,
        policyBefore: batchData.policy.before,
        policyAfter: batchData.policy.after,
        rewardMean: resolveRewardMean(batchData),
        loss: resolveLoss(batchData),
        checkpointId:
          batchData.policy.after.checkpointId ?? `policy-v${batchData.policy.after.policyVersion}`,
        experiencesSubmitted: resolveExperiencesSubmitted(batchData),
        trainAccepted: resolveTrainAccepted(batchData),
        trainUpdateApplied: batchData.policy.trainUpdateApplied,
      });
      updateLearningEvidence(session);
      session.updatedAt = nowIso();

      if (
        session.bestAttempt !== null &&
        isInsideSuccessRadius(session.bestAttempt) &&
        session.stopOnSuccess &&
        !session.continueAfterSuccess
      ) {
        session.status = "success";
        session.stopReason = "success";
        session.stopMessage = `Target reached at attempt #${session.bestAttempt.runIndex + 1}.`;
        break;
      }
    }

    if (session.stopRequested && session.status === "running") {
      session.status = "stopped";
      session.stopReason = "user_stopped";
      session.stopMessage = "Training stopped by user.";
    } else if (session.status === "running") {
      session.status =
        session.bestAttempt !== null && isInsideSuccessRadius(session.bestAttempt)
          ? "success"
          : "completed";
      session.stopReason = session.status === "success" ? "success" : "budget_exhausted";
      session.stopMessage =
        session.status === "success"
          ? `Target reached at attempt #${session.bestAttempt!.runIndex + 1}.`
          : `Reached training budget (${session.totalAttemptBudget} attempts).`;
    }
  } catch (error) {
    session.status = "failed";
    session.stopReason = "session_error";
    session.stopMessage = error instanceof Error ? error.message : "Training session failed.";
    session.error = {
      code: PRODUCT_ERROR_CODES.INTERNAL_ERROR,
      message: session.stopMessage,
    };
  } finally {
    updateLearningEvidence(session);
    session.updatedAt = nowIso();
    session.runningPromise = null;
  }
}

export function resetAiTrainingSessionStore(): void {
  sessions.clear();
}

export function getAiTrainingSession(sessionId: string): AiTrainingSessionSnapshot | null {
  const session = sessions.get(sessionId);
  return session === undefined ? null : snapshotSession(session);
}

export async function startAiTrainingSession(
  body: unknown,
  requestId: string,
  env: Env,
): Promise<ProductResponse<AiTrainingSessionSnapshot>> {
  let request: AiTrainingSessionStartRequest;

  try {
    request = aiTrainingSessionStartRequestSchema.parse(body);
  } catch (error) {
    if (error instanceof ZodError) {
      return buildInvalidRequestError(requestId, mapZodErrorToProductIssues(error));
    }

    throw error;
  }

  const sessionId = createSessionId(requestId);
  const createdAt = nowIso();
  const session: MutableAiTrainingSession = {
    sessionId,
    missionText: request.missionText,
    effectiveMissionText: resolveProductMissionText({
      missionText: request.missionText,
      targetPoint: request.targetPoint,
    }),
    targetPoint: request.targetPoint,
    startPose: { x: 25, y: 25, headingRad: 0 },
    totalAttemptBudget: request.totalAttempts,
    batchSize: request.batchSize,
    currentAttemptIndex: 0,
    status: "running",
    attempts: [],
    currentAttempt: null,
    bestAttempt: null,
    bestAttemptId: null,
    policyBefore: null,
    policyAfter: null,
    policyUpdateEvents: [],
    learningEvidence: {
      experiencesSubmitted: 0,
      updateBatchCount: 0,
      trainAcceptedCount: 0,
      trainUpdateApplied: false,
      bestCameFromSafetyRecovery: false,
    },
    stopReason: null,
    stopMessage: null,
    error: null,
    stopOnSuccess: request.stopOnSuccess,
    continueAfterSuccess: request.continueAfterSuccess,
    stopRequested: false,
    runningPromise: null,
    createdAt,
    updatedAt: createdAt,
  };

  sessions.set(sessionId, session);
  session.runningPromise = new Promise((resolve) => {
    setTimeout(() => {
      void runTrainingSession(session, env).then(resolve);
    }, 0);
  });

  return buildProductSuccess(requestId, snapshotSession(session));
}

export function readAiTrainingSession(
  sessionId: string,
  requestId: string,
): ProductResponse<AiTrainingSessionSnapshot> {
  const session = getAiTrainingSession(sessionId);

  if (session === null) {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.INVALID_REQUEST,
      message: "Training session was not found.",
      details: { sessionId },
    });
  }

  return buildProductSuccess(requestId, session);
}

export function stopAiTrainingSession(
  sessionId: string,
  requestId: string,
): ProductResponse<AiTrainingSessionSnapshot> {
  const session = sessions.get(sessionId);

  if (session === undefined) {
    return buildProductError({
      requestId,
      code: PRODUCT_ERROR_CODES.INVALID_REQUEST,
      message: "Training session was not found.",
      details: { sessionId },
    });
  }

  if (session.status === "running") {
    session.stopRequested = true;
    session.status = "stopped";
    session.stopReason = "user_stopped";
    session.stopMessage = "Training stopped by user.";
    session.updatedAt = nowIso();
  }

  return buildProductSuccess(requestId, snapshotSession(session));
}
