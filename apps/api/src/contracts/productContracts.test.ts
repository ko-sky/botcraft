import {
  drive10mMissionIntent,
  simpleCarV1RobotDefinition,
  type TelemetryPoint,
} from "@modubot/domain";
import { parseAndCompileMission } from "@modubot/compiler";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";

import {
  PRODUCT_API_ROUTES,
  PRODUCT_DEFAULT_ROBOT_ID,
  buildMissionParseResponseData,
  buildMissionRunPipeline,
  buildMissionRunResponseData,
  buildScriptCompileResponseData,
  buildSimulationOutcome,
  buildTelemetrySummary,
  missionRunRequestSchema,
  parseMissionParseRequest,
  parseMissionRunRequest,
  scriptCompileRequestSchema,
  simulationRunRequestSchema,
  wrapMissionRunSuccess,
} from "./productApi.js";
import {
  PRODUCT_ERROR_CODES,
  buildInvalidRequestError,
  buildPipelineError,
  buildProductSuccess,
  getHttpStatusForProductError,
  isProductErrorResponse,
  isProductSuccessResponse,
  mapCompilerIssueToProductIssue,
  mapZodErrorToProductIssues,
  productErrorCodeForPhase,
} from "./productErrors.js";

describe("product API routes", () => {
  it("defines four POST product endpoints separate from diagnostic smoke routes", () => {
    expect(PRODUCT_API_ROUTES.missionParse).toEqual({ method: "POST", path: "/mission/parse" });
    expect(PRODUCT_API_ROUTES.scriptCompile).toEqual({
      method: "POST",
      path: "/script/compile",
    });
    expect(PRODUCT_API_ROUTES.simulationRun).toEqual({
      method: "POST",
      path: "/simulation/run",
    });
    expect(PRODUCT_API_ROUTES.missionRun).toEqual({ method: "POST", path: "/mission/run" });
  });
});

describe("product request schemas", () => {
  it("accepts mission parse requests with optional default robot id", () => {
    expect(parseMissionParseRequest({ missionText: "Drive 10 meters" })).toEqual({
      missionText: "Drive 10 meters",
    });

    expect(
      parseMissionParseRequest({
        missionText: "Проедь 10 метров",
        robotId: PRODUCT_DEFAULT_ROBOT_ID,
      }),
    ).toEqual({
      missionText: "Проедь 10 метров",
      robotId: PRODUCT_DEFAULT_ROBOT_ID,
    });
  });

  it("rejects empty mission text", () => {
    expect(() => parseMissionParseRequest({ missionText: "" })).toThrow(ZodError);
  });

  it("accepts script compile requests with domain mission intent", () => {
    expect(scriptCompileRequestSchema.parse({ intent: drive10mMissionIntent })).toEqual({
      intent: drive10mMissionIntent,
    });
  });

  it("accepts simulation run requests with validated script and intent", () => {
    const compiled = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    expect(
      simulationRunRequestSchema.parse({
        intent: compiled.intent,
        script: compiled.script,
        includeTelemetry: false,
      }),
    ).toEqual({
      intent: compiled.intent,
      script: compiled.script,
      includeTelemetry: false,
    });
  });

  it("accepts consolidated mission run requests", () => {
    expect(parseMissionRunRequest({ missionText: "drive 10 meters" })).toEqual({
      missionText: "drive 10 meters",
    });
  });
});

describe("product response builders", () => {
  it("builds mission parse response data aligned with compiler output", () => {
    const compiled = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    const data = buildMissionParseResponseData({
      sourceText: compiled.sourceText,
      intent: compiled.intent,
    });

    expect(data.robotId).toBe(PRODUCT_DEFAULT_ROBOT_ID);
    expect(data.intent).toEqual(compiled.intent);
  });

  it("builds compile and mission run payloads from compiler success", () => {
    const compiled = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    const compileData = buildScriptCompileResponseData({
      intent: compiled.intent,
      script: compiled.script,
      prettyScript: compiled.prettyScript,
      notes: compiled.notes,
      strategy: compiled.strategy,
    });

    expect(compileData.validationResult).toEqual({ ok: true });
    expect(compileData.script.commands).toHaveLength(2);

    const telemetry: TelemetryPoint[] = [
      {
        timeMs: 0,
        x: 0,
        y: 0,
        headingRad: 0,
        velocityMps: 0,
        batteryRemainingWh: 100,
        distanceTravelledMeters: 0,
      },
      {
        timeMs: 1000,
        x: 1.5,
        y: 0,
        headingRad: 0,
        velocityMps: 0.2,
        batteryRemainingWh: 99,
        distanceTravelledMeters: 1.5,
      },
    ];

    const simulation = buildSimulationOutcome({
      result: {
        status: "failed",
        targetDistanceMeters: 10,
        actualDistanceMeters: 2.8324599364765253,
        errorMeters: -7.167540063523475,
        durationMs: 1000,
        batteryUsedWh: 1,
        telemetry,
      },
      telemetry,
      toleranceMeters: 0.2,
      batteryUsedPercent: 1,
      reason: "Undershoot",
      includeTelemetry: true,
    });

    const missionRunData = buildMissionRunResponseData({
      sourceText: compiled.sourceText,
      intent: compiled.intent,
      script: compiled.script,
      prettyScript: compiled.prettyScript,
      compileNotes: compiled.notes,
      strategy: compiled.strategy,
      simulation,
      pipeline: buildMissionRunPipeline("failed"),
    });

    const wrapped = wrapMissionRunSuccess(missionRunData, "req-mission-run-1");
    expect(isProductSuccessResponse(wrapped)).toBe(true);
    expect(wrapped.requestId).toBe("req-mission-run-1");
    expect(missionRunData.simulation.telemetrySummary.sampleCount).toBe(2);
  });

  it("builds telemetry summary from the last telemetry point", () => {
    const summary = buildTelemetrySummary([
      {
        timeMs: 0,
        x: 0,
        y: 0,
        headingRad: 0,
        velocityMps: 0,
        batteryRemainingWh: 100,
        distanceTravelledMeters: 0,
      },
      {
        timeMs: 500,
        x: 2,
        y: 0,
        headingRad: 0,
        velocityMps: 0.4,
        batteryRemainingWh: 98,
        distanceTravelledMeters: 2,
      },
    ]);

    expect(summary).toEqual({
      sampleCount: 2,
      durationMs: 500,
      finalDistanceMeters: 2,
      finalVelocityMps: 0.4,
      finalBatteryRemainingWh: 98,
    });
  });
});

describe("product error model", () => {
  it("maps pipeline phases to stable error codes and HTTP statuses", () => {
    expect(productErrorCodeForPhase("parse")).toBe(PRODUCT_ERROR_CODES.MISSION_PARSE_FAILED);
    expect(productErrorCodeForPhase("validate")).toBe(PRODUCT_ERROR_CODES.SCRIPT_VALIDATION_FAILED);
    expect(getHttpStatusForProductError(PRODUCT_ERROR_CODES.INVALID_REQUEST)).toBe(400);
    expect(getHttpStatusForProductError(PRODUCT_ERROR_CODES.MISSION_PARSE_FAILED)).toBe(422);
    expect(getHttpStatusForProductError(PRODUCT_ERROR_CODES.INTERNAL_ERROR)).toBe(500);
  });

  it("builds invalid request and pipeline errors with issues", () => {
    const invalid = buildInvalidRequestError("req-1", [
      { code: "INVALID_REQUEST_FIELD", message: "Required", path: "missionText" },
    ]);

    expect(isProductErrorResponse(invalid)).toBe(true);
    expect(invalid.error.code).toBe(PRODUCT_ERROR_CODES.INVALID_REQUEST);

    const pipeline = buildPipelineError({
      requestId: "req-2",
      phase: "parse",
      message: "Mission parsing failed.",
      issues: [{ code: "UNSUPPORTED_MISSION", message: "Unsupported mission text." }],
    });

    expect(pipeline.error.phase).toBe("parse");
    expect(pipeline.error.code).toBe(PRODUCT_ERROR_CODES.MISSION_PARSE_FAILED);
  });

  it("maps compiler and zod issues into product issue shape", () => {
    expect(
      mapCompilerIssueToProductIssue({
        code: "UNSUPPORTED_MISSION",
        message: "Unsupported mission text.",
      }),
    ).toEqual({
      code: "UNSUPPORTED_MISSION",
      message: "Unsupported mission text.",
    });

    const zodIssues = mapZodErrorToProductIssues(
      missionRunRequestSchema.safeParse({ missionText: "" }).error!,
    );

    expect(zodIssues[0]?.path).toBe("missionText");
    expect(zodIssues[0]?.code).toBe("INVALID_REQUEST_FIELD");
  });

  it("builds success envelope with request id", () => {
    const success = buildProductSuccess("req-ok", { value: 1 });
    expect(success).toEqual({ ok: true, requestId: "req-ok", data: { value: 1 } });
  });
});
