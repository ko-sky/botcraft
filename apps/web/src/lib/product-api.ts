import { getApiBaseUrl } from "./api";

export type ProductApiIssue = {
  code: string;
  message: string;
  path?: string;
};

export type ProductErrorBody = {
  code: string;
  message: string;
  phase?: "parse" | "compile" | "validate" | "simulate";
  issues?: ProductApiIssue[];
  details?: Record<string, unknown>;
};

export type ProductErrorResponse = {
  ok: false;
  requestId: string;
  error: ProductErrorBody;
};

export type MissionIntentSummary = {
  type: "drive_distance";
  direction: "forward" | "backward";
  distanceMeters: number;
  toleranceMeters: number;
};

export type ModuleRotateCommand = {
  moduleId: string;
  op: "ROTATE";
  speed: number;
  durationMs: number;
};

export type ModuleScriptSummary = {
  scriptId: string;
  robotId: string;
  version: string;
  commands: ModuleRotateCommand[];
};

export type TelemetryPointSummary = {
  timeMs: number;
  x: number;
  y: number;
  headingRad: number;
  velocityMps: number;
  batteryRemainingWh: number;
  distanceTravelledMeters: number;
};

export type MissionRunSuccessData = {
  sourceText: string;
  robotId: string;
  intent: MissionIntentSummary;
  script: ModuleScriptSummary;
  prettyScript: string;
  compileNotes: Array<{ code: string; message: string }>;
  strategy: { id: string; description: string };
  pipeline: {
    status: "completed";
    phases: {
      parse: "success";
      compile: "success";
      validate: "success";
      simulate: "success";
    };
    missionStatus: "success" | "failed";
  };
  simulation: {
    result: {
      status: "success" | "failed";
      targetDistanceMeters: number;
      actualDistanceMeters: number;
      errorMeters: number;
      durationMs: number;
      batteryUsedWh: number;
      telemetry: TelemetryPointSummary[];
    };
    telemetrySummary: {
      sampleCount: number;
      durationMs: number;
      finalDistanceMeters: number;
      finalVelocityMps: number;
      finalBatteryRemainingWh: number;
    };
    toleranceMeters: number;
    batteryUsedPercent: number;
    reason: string | null;
    telemetry?: TelemetryPointSummary[];
  };
};

export type MissionRunSuccessResponse = {
  ok: true;
  requestId: string;
  data: MissionRunSuccessData;
};

export type MissionRunResponse = MissionRunSuccessResponse | ProductErrorResponse;

export type MissionRunRequest = {
  missionText: string;
  includeTelemetry?: boolean;
};

export class MissionRunRequestError extends Error {
  readonly response: ProductErrorResponse;

  constructor(response: ProductErrorResponse) {
    super(response.error.message);
    this.name = "MissionRunRequestError";
    this.response = response;
  }
}

export async function fetchMissionRun(request: MissionRunRequest): Promise<MissionRunSuccessData> {
  const response = await fetch(`${getApiBaseUrl()}/mission/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    cache: "no-store",
    body: JSON.stringify(request),
  });

  const body = (await response.json()) as MissionRunResponse;

  if (!body.ok) {
    throw new MissionRunRequestError(body);
  }

  return body.data;
}
