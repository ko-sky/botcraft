import { getApiBaseUrl } from "./api";
import type {
  MissionIntentSummary,
  ModuleScriptSummary,
  ProductErrorResponse,
} from "./product-api";

export type TrainingPatchStrategyId = "heuristic" | "local_ai";

export type TrainingRunRecord = {
  runId: string;
  runIndex: number;
  batchNumber?: number;
  policyVersionUsed?: number;
  patchedPhase?: string;
  patchReason?: string;
  safetyRecoveryUsed?: boolean;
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
    telemetrySampleCount?: number;
    reason?: string | null;
    distanceToTargetMeters?: number;
    finalPosition?: { x: number; y: number };
    reachPoint?: {
      plannedDriveDistanceMeters: number;
      travelledDistanceMeters: number;
      alongTrackProgressMeters: number;
      crossTrackErrorMeters: number;
      headingErrorRad: number;
      finalDistanceToTargetMeters: number;
      targetReached: boolean;
    };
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

export type LocalAiDisabledCompatibility = {
  enabled: false;
  available: false;
  reason: "not_implemented" | "not_configured";
};

export type LocalAiLearningEvidence = {
  trainCalled: boolean;
  updateApplied: boolean;
  experienceCount: number;
  rewardMean?: number;
  lossValue?: number | null;
  skippedReason?: string | null;
};

export type LocalAiControllerEvidence = {
  controllerVersion: string;
  activePolicyHeadId: "motor_duration_v1";
  policyVersionBefore: number;
  policyVersionAfter: number;
  checkpointIdBefore: string;
  checkpointIdAfter: string;
};

export type LocalAiSafetyGuardEvidence = {
  applied: true;
  reason: "unsafe_physical_scale";
  aiScale: number;
  expectedScale: number;
  action: "fallback_to_heuristic" | "rejected" | "clamped";
};

export type LocalAiActiveCompatibility = {
  enabled: true;
  available: true;
  strategy?: "local_ai";
  usedFallback?: false;
  controllerVersion?: string;
  trainingSteps: number;
  policyVersion: number;
  experiencesSubmitted: number;
  trainUpdateStatus: "accepted" | "accepted_stub" | "skipped" | "failed";
  controller?: LocalAiControllerEvidence;
  learning?: LocalAiLearningEvidence;
  safetyGuard?: LocalAiSafetyGuardEvidence;
};

export type LocalAiFallbackCompatibility = {
  enabled: true;
  available: false;
  reason: "unavailable";
  usedFallback: true;
  strategy?: "heuristic";
  learning?: LocalAiLearningEvidence;
};

export type LocalAiCompatibility =
  | LocalAiDisabledCompatibility
  | LocalAiActiveCompatibility
  | LocalAiFallbackCompatibility;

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
    latestRunErrorDeltaMeters?: number;
    bestKnownPreserved: boolean;
    improvementHeadline: string;
  };
  targetDistanceMeters: number;
  initialActualDistanceMeters: number;
  bestActualDistanceMeters: number;
  bestErrorMeters: number;
  prettyScript: string;
  compileNotes: Array<{ code: string; message: string }>;
  strategy: { id: string; description: string };
  trainingStrategy: {
    id: string;
    description: string;
    patchSource:
      | "initial_compiler"
      | "heuristic_optimizer"
      | "manual_correction"
      | "ai_controller"
      | "physical_bracket_recovery"
      | "phase_recovery";
  };
  instructionView: {
    initialCandidate: {
      script: ModuleScriptSummary;
      versionLabel: string;
      validationState: string;
    };
    versions: Array<{
      versionId: string;
      versionLabel: string;
      runIndex: number;
    }>;
    bestKnown: {
      selectedRunId: string;
      runIndex: number;
      selectionReason: string;
    } | null;
  };
  appliedInstructionPatches: Array<{
    source: string;
    strategyId: string;
    rationale: string;
    status: string;
    validationState: string;
    changes: Array<{
      moduleId: string;
      field: string;
      previousValue: number;
      nextValue: number;
      scaleFactor?: number;
    }>;
    phaseEvidence?: {
      patchedPhase: "differential_turn" | "drive_forward";
      frozenPhase?: "differential_turn" | "drive_forward";
      headingGate: "accepted" | "rejected";
      headingErrorDeg: number;
      scaleFactor?: number;
    };
  }>;
  lastInstructionPatch: TrainingRunSuccessData["appliedInstructionPatches"][number] | null;
  localAi: LocalAiCompatibility;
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
  trainingStrategy?: TrainingPatchStrategyId;
  fallbackToHeuristic?: boolean;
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
