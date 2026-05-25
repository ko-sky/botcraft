import { getApiBaseUrl } from "./api";
import type { ProductErrorResponse } from "./product-api";
import type { TrainingRunSuccessData } from "./training-api";

export type AiTargetPoint = {
  x: number;
  y: number;
};

export type AiPolicyMetadata = {
  policyVersion: number;
  checkpointId?: string;
  controllerVersion?: string;
  activePolicyHeadId?: string;
};

export type AiRunSuccessData = {
  mode: "inference";
  sourceText: string;
  robotId: string;
  intent: TrainingRunSuccessData["intent"];
  compile: {
    initialScript: TrainingRunSuccessData["initialScript"];
    prettyScript: string;
    compileNotes: Array<{ code: string; message: string }>;
    strategy: { id: string; description: string };
  };
  policy: {
    before: AiPolicyMetadata;
    after: AiPolicyMetadata;
    trainUpdateApplied: false;
  };
  attempt: TrainingRunSuccessData["runs"][number];
  executionScript: TrainingRunSuccessData["initialScript"];
  instructionPatch: TrainingRunSuccessData["appliedInstructionPatches"][number] | null;
  safetyRecovery: {
    applied: boolean;
    label?: string;
  };
  learning: {
    mode: "inference";
    trainUpdateApplied: false;
    trainCalled: false;
    experiencesSubmitted: 0;
  };
};

export type AiTrainSuccessData = TrainingRunSuccessData & {
  mode: "learning";
  policy: {
    before: AiPolicyMetadata;
    after: AiPolicyMetadata;
    trainUpdateApplied: boolean;
  };
};

export type AiTrainingSessionStatus =
  | "idle"
  | "running"
  | "completed"
  | "stopped"
  | "failed"
  | "success";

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

export type AiTrainingSessionData = {
  sessionId: string;
  targetPoint: AiTargetPoint;
  startPose: { x: number; y: number; headingRad: number };
  totalAttemptBudget: number;
  batchSize: number;
  currentAttemptIndex: number;
  status: AiTrainingSessionStatus;
  attempts: TrainingRunSuccessData["runs"];
  currentAttempt: TrainingRunSuccessData["runs"][number] | null;
  bestAttempt: TrainingRunSuccessData["runs"][number] | null;
  bestAttemptId: string | null;
  policyBefore: AiPolicyMetadata | null;
  policyAfter: AiPolicyMetadata | null;
  policyUpdateEvents: AiTrainingPolicyUpdateEvent[];
  learningEvidence: {
    experiencesSubmitted: number;
    updateBatchCount: number;
    trainAcceptedCount: number;
    trainUpdateApplied: boolean;
    bestCameFromSafetyRecovery: boolean;
  };
  stopReason: string | null;
  stopMessage: string | null;
  error: ProductErrorResponse["error"] | null;
  stopOnSuccess: boolean;
  continueAfterSuccess: boolean;
  createdAt: string;
  updatedAt: string;
};

type ProductSuccessResponse<T> = {
  ok: true;
  requestId: string;
  data: T;
};

export class AiRunRequestError extends Error {
  readonly response: ProductErrorResponse;

  constructor(response: ProductErrorResponse) {
    super(response.error.message);
    this.name = "AiRunRequestError";
    this.response = response;
  }
}

export class AiTrainRequestError extends Error {
  readonly response: ProductErrorResponse;

  constructor(response: ProductErrorResponse) {
    super(response.error.message);
    this.name = "AiTrainRequestError";
    this.response = response;
  }
}

export class AiTrainingSessionRequestError extends Error {
  readonly response: ProductErrorResponse;

  constructor(response: ProductErrorResponse) {
    super(response.error.message);
    this.name = "AiTrainingSessionRequestError";
    this.response = response;
  }
}

export type AiLearningResetSuccessData = {
  message: string;
  policyBefore: AiPolicyMetadata;
  policyAfter: AiPolicyMetadata;
  checkpointArchived: boolean;
  archivePath?: string;
  experienceLogEntryCount: number;
};

export class AiLearningResetRequestError extends Error {
  readonly response: ProductErrorResponse;

  constructor(response: ProductErrorResponse) {
    super(response.error.message);
    this.name = "AiLearningResetRequestError";
    this.response = response;
  }
}

export async function fetchAiLearningReset(): Promise<AiLearningResetSuccessData> {
  const response = await fetch(`${getApiBaseUrl()}/ai/learning/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  const payload = (await response.json()) as
    | ProductSuccessResponse<AiLearningResetSuccessData>
    | ProductErrorResponse;

  if (!response.ok || !payload.ok) {
    throw new AiLearningResetRequestError(
      payload.ok
        ? {
            ok: false,
            requestId: "client",
            error: { code: "HTTP_ERROR", message: `HTTP ${response.status}` },
          }
        : payload,
    );
  }

  return payload.data;
}

export async function fetchAiRun(body: {
  missionText: string;
  targetPoint: AiTargetPoint;
  includeTelemetry?: boolean;
}): Promise<AiRunSuccessData> {
  const response = await fetch(`${getApiBaseUrl()}/ai/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const payload = (await response.json()) as
    | ProductSuccessResponse<AiRunSuccessData>
    | ProductErrorResponse;

  if (!response.ok || !payload.ok) {
    throw new AiRunRequestError(
      payload.ok
        ? {
            ok: false,
            requestId: "client",
            error: { code: "HTTP_ERROR", message: `HTTP ${response.status}` },
          }
        : payload,
    );
  }

  return payload.data;
}

export async function fetchAiTrain(body: {
  missionText: string;
  targetPoint: AiTargetPoint;
  maxRuns?: number;
  stopOnSuccess?: boolean;
}): Promise<AiTrainSuccessData> {
  const response = await fetch(`${getApiBaseUrl()}/ai/train`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const payload = (await response.json()) as
    | ProductSuccessResponse<AiTrainSuccessData>
    | ProductErrorResponse;

  if (!response.ok || !payload.ok) {
    throw new AiTrainRequestError(
      payload.ok
        ? {
            ok: false,
            requestId: "client",
            error: { code: "HTTP_ERROR", message: `HTTP ${response.status}` },
          }
        : payload,
    );
  }

  return payload.data;
}

async function readSessionPayload(response: Response): Promise<AiTrainingSessionData> {
  const payload = (await response.json()) as
    | ProductSuccessResponse<AiTrainingSessionData>
    | ProductErrorResponse;

  if (!response.ok || !payload.ok) {
    throw new AiTrainingSessionRequestError(
      payload.ok
        ? {
            ok: false,
            requestId: "client",
            error: { code: "HTTP_ERROR", message: `HTTP ${response.status}` },
          }
        : payload,
    );
  }

  return payload.data;
}

export async function fetchAiTrainingSessionStart(body: {
  missionText: string;
  targetPoint: AiTargetPoint;
  totalAttempts: 50 | 100 | 300;
  batchSize: 5 | 10 | 20;
  stopOnSuccess: boolean;
  continueAfterSuccess: boolean;
}): Promise<AiTrainingSessionData> {
  const response = await fetch(`${getApiBaseUrl()}/ai/train/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  return readSessionPayload(response);
}

export async function fetchAiTrainingSession(sessionId: string): Promise<AiTrainingSessionData> {
  const response = await fetch(`${getApiBaseUrl()}/ai/train/sessions/${sessionId}`, {
    cache: "no-store",
  });

  return readSessionPayload(response);
}

export async function fetchAiTrainingSessionStop(
  sessionId: string,
): Promise<AiTrainingSessionData> {
  const response = await fetch(`${getApiBaseUrl()}/ai/train/sessions/${sessionId}/stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  return readSessionPayload(response);
}
