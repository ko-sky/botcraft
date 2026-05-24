import { getApiBaseUrl } from "./api";
import type {
  MissionIntentSummary,
  ModuleScriptSummary,
  ProductErrorResponse,
} from "./product-api";

export type TrainingRunRecord = {
  runId: string;
  runIndex: number;
  scriptVersion: string;
  script: ModuleScriptSummary;
  status: "pending" | "completed" | "error";
  metrics: {
    missionStatus: "success" | "failed";
    targetDistanceMeters: number;
    toleranceMeters: number;
    actualDistanceMeters: number;
    errorMeters: number;
    absoluteDistanceErrorMeters: number;
    distanceDeviation: "undershoot" | "overshoot" | "on_target";
    durationMs: number;
    batteryUsedWh: number;
  };
  score: {
    value: number;
    success: boolean;
    absoluteDistanceErrorMeters: number;
    signedDistanceErrorMeters: number;
  };
  missionStatus: "success" | "failed";
  reason: string | null;
  telemetrySummary: {
    sampleCount: number;
    durationMs: number;
    finalDistanceMeters: number;
  };
};

export type TrainingRunSuccessData = {
  sessionId: string;
  sourceText: string;
  robotId: string;
  intent: MissionIntentSummary;
  initialScript: ModuleScriptSummary;
  initialRun: TrainingRunRecord;
  runs: TrainingRunRecord[];
  bestRun: {
    runId: string;
    runIndex: number;
    scriptVersion: string;
    missionStatus: "success" | "failed";
    selectionReason: string;
  } | null;
  bestScript: ModuleScriptSummary | null;
  finalStatus: "idle" | "running" | "completed" | "failed";
  stopReason:
    | "success"
    | "max_runs_reached"
    | "patch_rejected"
    | "no_improvement"
    | "simulation_error";
  stopMessage: string;
  improvementSummary: {
    initialAbsoluteErrorMeters: number;
    bestAbsoluteErrorMeters: number;
    errorReductionMeters: number;
    reachedTarget: boolean;
    runCount: number;
  };
  targetDistanceMeters: number;
  initialActualDistanceMeters: number;
  bestActualDistanceMeters: number;
  bestErrorMeters: number;
  prettyScript: string;
  compileNotes: Array<{ code: string; message: string }>;
  strategy: { id: string; description: string };
};

export type TrainingRunSuccessResponse = {
  ok: true;
  requestId: string;
  data: TrainingRunSuccessData;
};

export type TrainingRunResponse = TrainingRunSuccessResponse | ProductErrorResponse;

export type TrainingRunRequest = {
  missionText: string;
  maxRuns?: number;
};

export class TrainingRunRequestError extends Error {
  readonly response: ProductErrorResponse;

  constructor(response: ProductErrorResponse) {
    super(response.error.message);
    this.name = "TrainingRunRequestError";
    this.response = response;
  }
}

export async function fetchTrainingRun(
  request: TrainingRunRequest,
): Promise<TrainingRunSuccessData> {
  const response = await fetch(`${getApiBaseUrl()}/training/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    cache: "no-store",
    body: JSON.stringify(request),
  });

  const body = (await response.json()) as TrainingRunResponse;

  if (!body.ok) {
    throw new TrainingRunRequestError(body);
  }

  return body.data;
}
