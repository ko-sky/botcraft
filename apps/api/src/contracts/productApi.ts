import {
  driveDistanceMissionIntentSchema,
  ROBOT_ID_SIMPLE_CAR_V1,
  simulationResultSchema,
  simulationResultStatusSchema,
  telemetryPointSchema,
  type DriveDistanceMissionIntent,
  type SimulationResult,
  type SimulationResultStatus,
  type TelemetryPoint,
} from "@modubot/domain";
import { moduleScriptSchema, type ModuleScript } from "@modubot/dsl";
import { z } from "zod";

import {
  buildProductSuccess,
  createProductRequestId,
  type ProductPipelinePhase,
  type ProductSuccessResponse,
} from "./productErrors.js";

/** MVP default robot for product routes when `robotId` is omitted. */
export const PRODUCT_DEFAULT_ROBOT_ID = ROBOT_ID_SIMPLE_CAR_V1;

/** Product route registry — POST handlers registered in EPIC-06 Streams B–D. */
export const PRODUCT_API_ROUTES = {
  missionParse: {
    method: "POST" as const,
    path: "/mission/parse",
  },
  scriptCompile: {
    method: "POST" as const,
    path: "/script/compile",
  },
  simulationRun: {
    method: "POST" as const,
    path: "/simulation/run",
  },
  missionRun: {
    method: "POST" as const,
    path: "/mission/run",
  },
} as const;

export type ProductRouteKey = keyof typeof PRODUCT_API_ROUTES;

export const compileStrategySchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1),
});

export const compilerNoteSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
});

export type ProductCompileStrategy = z.infer<typeof compileStrategySchema>;
export type ProductCompilerNote = z.infer<typeof compilerNoteSchema>;

export const telemetrySummarySchema = z.object({
  sampleCount: z.number().int().nonnegative(),
  durationMs: z.number().nonnegative(),
  finalDistanceMeters: z.number().nonnegative(),
  finalVelocityMps: z.number().nonnegative(),
  finalBatteryRemainingWh: z.number().nonnegative(),
});

export type TelemetrySummary = z.infer<typeof telemetrySummarySchema>;

export const missionParseRequestSchema = z.object({
  missionText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
});

export type MissionParseRequest = z.infer<typeof missionParseRequestSchema>;

export const missionParseResponseDataSchema = z.object({
  sourceText: z.string().min(1),
  intent: driveDistanceMissionIntentSchema,
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID),
});

export type MissionParseResponseData = z.infer<typeof missionParseResponseDataSchema>;

export const scriptCompileRequestSchema = z.object({
  intent: driveDistanceMissionIntentSchema,
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
});

export type ScriptCompileRequest = z.infer<typeof scriptCompileRequestSchema>;

export const scriptCompileResponseDataSchema = z.object({
  intent: driveDistanceMissionIntentSchema,
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID),
  script: moduleScriptSchema,
  prettyScript: z.string().min(1),
  validationResult: z.object({ ok: z.literal(true) }),
  notes: z.array(compilerNoteSchema),
  strategy: compileStrategySchema,
});

export type ScriptCompileResponseData = z.infer<typeof scriptCompileResponseDataSchema>;

export const simulationRunRequestSchema = z.object({
  intent: driveDistanceMissionIntentSchema,
  script: moduleScriptSchema,
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
  includeTelemetry: z.boolean().optional(),
});

export type SimulationRunRequest = z.infer<typeof simulationRunRequestSchema>;

export const simulationOutcomeSchema = z.object({
  result: simulationResultSchema,
  telemetrySummary: telemetrySummarySchema,
  toleranceMeters: z.number().nonnegative(),
  batteryUsedPercent: z.number().nonnegative(),
  reason: z.string().nullable(),
  telemetry: z.array(telemetryPointSchema).optional(),
});

export type SimulationOutcome = z.infer<typeof simulationOutcomeSchema>;

export const simulationRunResponseDataSchema = z.object({
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID),
  intent: driveDistanceMissionIntentSchema,
  script: moduleScriptSchema,
  simulation: simulationOutcomeSchema,
});

export type SimulationRunResponseData = z.infer<typeof simulationRunResponseDataSchema>;

export const missionRunRequestSchema = z.object({
  missionText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID).optional(),
  includeTelemetry: z.boolean().optional(),
});

export type MissionRunRequest = z.infer<typeof missionRunRequestSchema>;

/** Per-phase status when the consolidated mission pipeline completes successfully. */
export const missionRunPhaseStatusSchema = z.literal("success");

export const missionRunPipelineSchema = z.object({
  /** API pipeline orchestration completed (parse → compile → validate → simulate). */
  status: z.literal("completed"),
  phases: z.object({
    parse: missionRunPhaseStatusSchema,
    compile: missionRunPhaseStatusSchema,
    validate: missionRunPhaseStatusSchema,
    simulate: missionRunPhaseStatusSchema,
  }),
  /** Physical mission outcome from simulation — distinct from pipeline completion. */
  missionStatus: simulationResultStatusSchema,
});

export type MissionRunPipeline = z.infer<typeof missionRunPipelineSchema>;

export const missionRunResponseDataSchema = z.object({
  sourceText: z.string().min(1),
  robotId: z.literal(PRODUCT_DEFAULT_ROBOT_ID),
  intent: driveDistanceMissionIntentSchema,
  script: moduleScriptSchema,
  prettyScript: z.string().min(1),
  compileNotes: z.array(compilerNoteSchema),
  strategy: compileStrategySchema,
  simulation: simulationOutcomeSchema,
  pipeline: missionRunPipelineSchema,
});

export type MissionRunResponseData = z.infer<typeof missionRunResponseDataSchema>;

export type MissionParseSuccessResponse = ProductSuccessResponse<MissionParseResponseData>;
export type ScriptCompileSuccessResponse = ProductSuccessResponse<ScriptCompileResponseData>;
export type SimulationRunSuccessResponse = ProductSuccessResponse<SimulationRunResponseData>;
export type MissionRunSuccessResponse = ProductSuccessResponse<MissionRunResponseData>;

/** Default pipeline phase labels for product error messages. */
export const PRODUCT_PIPELINE_PHASE_LABELS: Record<ProductPipelinePhase, string> = {
  parse: "Mission parsing failed.",
  compile: "Mission compilation failed.",
  validate: "Module script validation failed.",
  simulate: "Simulation execution failed.",
};

export function resolveProductRobotId(
  robotId: typeof PRODUCT_DEFAULT_ROBOT_ID | undefined,
): typeof PRODUCT_DEFAULT_ROBOT_ID {
  return robotId ?? PRODUCT_DEFAULT_ROBOT_ID;
}

export function parseMissionParseRequest(value: unknown): MissionParseRequest {
  return missionParseRequestSchema.parse(value);
}

export function parseScriptCompileRequest(value: unknown): ScriptCompileRequest {
  return scriptCompileRequestSchema.parse(value);
}

export function parseSimulationRunRequest(value: unknown): SimulationRunRequest {
  return simulationRunRequestSchema.parse(value);
}

export function parseMissionRunRequest(value: unknown): MissionRunRequest {
  return missionRunRequestSchema.parse(value);
}

export function buildTelemetrySummary(telemetry: TelemetryPoint[]): TelemetrySummary {
  const lastPoint = telemetry.at(-1);

  if (lastPoint === undefined) {
    return {
      sampleCount: 0,
      durationMs: 0,
      finalDistanceMeters: 0,
      finalVelocityMps: 0,
      finalBatteryRemainingWh: 0,
    };
  }

  return telemetrySummarySchema.parse({
    sampleCount: telemetry.length,
    durationMs: lastPoint.timeMs,
    finalDistanceMeters: lastPoint.distanceTravelledMeters,
    finalVelocityMps: lastPoint.velocityMps,
    finalBatteryRemainingWh: lastPoint.batteryRemainingWh,
  });
}

export function buildSimulationOutcome(params: {
  result: SimulationResult;
  telemetry: TelemetryPoint[];
  toleranceMeters: number;
  batteryUsedPercent: number;
  reason?: string;
  includeTelemetry?: boolean;
}): SimulationOutcome {
  const outcome: SimulationOutcome = {
    result: params.result,
    telemetrySummary: buildTelemetrySummary(params.telemetry),
    toleranceMeters: params.toleranceMeters,
    batteryUsedPercent: params.batteryUsedPercent,
    reason: params.reason ?? null,
  };

  if (params.includeTelemetry !== false) {
    outcome.telemetry = params.telemetry;
  }

  return simulationOutcomeSchema.parse(outcome);
}

export function buildMissionParseResponseData(params: {
  sourceText: string;
  intent: DriveDistanceMissionIntent;
  robotId?: typeof PRODUCT_DEFAULT_ROBOT_ID;
}): MissionParseResponseData {
  return missionParseResponseDataSchema.parse({
    sourceText: params.sourceText,
    intent: params.intent,
    robotId: resolveProductRobotId(params.robotId),
  });
}

export function buildScriptCompileResponseData(params: {
  intent: DriveDistanceMissionIntent;
  script: ModuleScript;
  prettyScript: string;
  notes: ProductCompilerNote[];
  strategy: ProductCompileStrategy;
  robotId?: typeof PRODUCT_DEFAULT_ROBOT_ID;
}): ScriptCompileResponseData {
  return scriptCompileResponseDataSchema.parse({
    intent: params.intent,
    robotId: resolveProductRobotId(params.robotId),
    script: params.script,
    prettyScript: params.prettyScript,
    validationResult: { ok: true },
    notes: params.notes,
    strategy: params.strategy,
  });
}

export function buildSimulationRunResponseData(params: {
  intent: DriveDistanceMissionIntent;
  script: ModuleScript;
  simulation: SimulationOutcome;
  robotId?: typeof PRODUCT_DEFAULT_ROBOT_ID;
}): SimulationRunResponseData {
  return simulationRunResponseDataSchema.parse({
    robotId: resolveProductRobotId(params.robotId),
    intent: params.intent,
    script: params.script,
    simulation: params.simulation,
  });
}

export function buildMissionRunPipeline(missionStatus: SimulationResultStatus): MissionRunPipeline {
  return missionRunPipelineSchema.parse({
    status: "completed",
    phases: {
      parse: "success",
      compile: "success",
      validate: "success",
      simulate: "success",
    },
    missionStatus,
  });
}

export function buildMissionRunResponseData(params: {
  sourceText: string;
  intent: DriveDistanceMissionIntent;
  script: ModuleScript;
  prettyScript: string;
  compileNotes: ProductCompilerNote[];
  strategy: ProductCompileStrategy;
  simulation: SimulationOutcome;
  pipeline: MissionRunPipeline;
  robotId?: typeof PRODUCT_DEFAULT_ROBOT_ID;
}): MissionRunResponseData {
  return missionRunResponseDataSchema.parse({
    sourceText: params.sourceText,
    robotId: resolveProductRobotId(params.robotId),
    intent: params.intent,
    script: params.script,
    prettyScript: params.prettyScript,
    compileNotes: params.compileNotes,
    strategy: params.strategy,
    simulation: params.simulation,
    pipeline: params.pipeline,
  });
}

export function wrapMissionParseSuccess(
  data: MissionParseResponseData,
  requestId: string = createProductRequestId(),
): MissionParseSuccessResponse {
  return buildProductSuccess(requestId, data);
}

export function wrapScriptCompileSuccess(
  data: ScriptCompileResponseData,
  requestId: string = createProductRequestId(),
): ScriptCompileSuccessResponse {
  return buildProductSuccess(requestId, data);
}

export function wrapSimulationRunSuccess(
  data: SimulationRunResponseData,
  requestId: string = createProductRequestId(),
): SimulationRunSuccessResponse {
  return buildProductSuccess(requestId, data);
}

export function wrapMissionRunSuccess(
  data: MissionRunResponseData,
  requestId: string = createProductRequestId(),
): MissionRunSuccessResponse {
  return buildProductSuccess(requestId, data);
}
