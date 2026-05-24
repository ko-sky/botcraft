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
