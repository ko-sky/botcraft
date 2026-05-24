import {
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simpleCarV1RobotDefinition,
  simulationResultSchema,
} from "@modubot/domain";
import {
  assertValidModuleScript,
  normalizeLegacyModuleScript,
  parseModuleScript,
  type ModuleScript,
} from "@modubot/dsl";
import { runDriveDistanceSimulation } from "@modubot/sim";
import type { FastifyInstance } from "fastify";

/**
 * EPIC-00 reference script inlined — avoids filesystem dependency in Docker.
 * Intentionally omits `version`; normalization supplies the formal DSL default.
 */
export const REFERENCE_DRIVE_10M_LEGACY_SCRIPT = {
  scriptId: "drive_10m_initial",
  robotId: "simple_car_v1",
  commands: [
    { moduleId: "left_motor", op: "ROTATE", speed: 0.7, durationMs: 14_000 },
    { moduleId: "right_motor", op: "ROTATE", speed: 0.7, durationMs: 14_000 },
  ],
} as const;

/**
 * Diagnostic smoke path:
 * legacy reference script → DSL normalize → parse → validate → simulation.
 */
export function buildSmokeReferenceModuleScript(): ModuleScript {
  const normalized = normalizeLegacyModuleScript(REFERENCE_DRIVE_10M_LEGACY_SCRIPT);
  const script = parseModuleScript(normalized);
  assertValidModuleScript(script, simpleCarV1RobotDefinition);
  return script;
}

export type SimulationSmokeResponse = {
  diagnostic: true;
  note: string;
  status: "success" | "failed";
  targetDistanceMeters: number;
  actualDistanceMeters: number;
  errorMeters: number;
  toleranceMeters: number;
  durationMs: number;
  telemetrySamples: number;
  batteryUsedPercent: number;
  reason: string | null;
};

export function runSimulationSmoke(): SimulationSmokeResponse {
  const script = buildSmokeReferenceModuleScript();

  const output = runDriveDistanceSimulation({
    robot: simpleCarV1RobotDefinition,
    mission: drive10mMissionIntent,
    world: drive10mWorldDefinition,
    config: drive10mSimulationConfig,
    script,
  });

  simulationResultSchema.parse(output.result);

  return {
    diagnostic: true,
    note: "Diagnostic-only smoke run. Product routes: POST /simulation/run, POST /mission/run.",
    status: output.result.status,
    targetDistanceMeters: output.result.targetDistanceMeters,
    actualDistanceMeters: output.result.actualDistanceMeters,
    errorMeters: output.result.errorMeters,
    toleranceMeters: output.toleranceMeters,
    durationMs: output.result.durationMs,
    telemetrySamples: output.telemetry.length,
    batteryUsedPercent: output.batteryUsedPercent,
    reason: output.reason ?? null,
  };
}

export async function registerSimulationRoutes(app: FastifyInstance): Promise<void> {
  app.get("/simulation/smoke", async () => runSimulationSmoke());
}
