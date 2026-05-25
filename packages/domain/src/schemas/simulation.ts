import { z } from "zod";

import {
  DEFAULT_MAX_DURATION_MS,
  DEFAULT_TELEMETRY_INTERVAL_MS,
  DEFAULT_TICK_MS,
} from "../constants.js";
import { pose2dSchema, targetPointSchema } from "./world2d.js";

export const simulationConfigSchema = z.object({
  tickMs: z.number().int().positive(),
  telemetryIntervalMs: z.number().int().positive(),
  maxDurationMs: z.number().int().positive(),
});

export const telemetryPointSchema = z.object({
  timeMs: z.number().nonnegative(),
  x: z.number(),
  y: z.number(),
  headingRad: z.number(),
  velocityMps: z.number().nonnegative(),
  batteryRemainingWh: z.number().nonnegative(),
  distanceTravelledMeters: z.number().nonnegative(),
});

export const simulationResultStatusSchema = z.enum(["success", "failed"]);

export const simulationResultSchema = z.object({
  status: simulationResultStatusSchema,
  targetDistanceMeters: z.number(),
  actualDistanceMeters: z.number().nonnegative(),
  errorMeters: z.number(),
  durationMs: z.number().nonnegative(),
  batteryUsedWh: z.number().nonnegative(),
  telemetry: z.array(telemetryPointSchema),
  /** Final Euclidean distance to target point (reach_point_2d missions). */
  distanceToTargetMeters: z.number().nonnegative().optional(),
  finalPose: pose2dSchema.optional(),
  targetPoint: targetPointSchema.pick({ x: true, y: true }).optional(),
});

export type SimulationConfig = z.infer<typeof simulationConfigSchema>;
export type TelemetryPoint = z.infer<typeof telemetryPointSchema>;
export type SimulationResultStatus = z.infer<typeof simulationResultStatusSchema>;
export type SimulationResult = z.infer<typeof simulationResultSchema>;

export const defaultSimulationConfig: SimulationConfig = {
  tickMs: DEFAULT_TICK_MS,
  telemetryIntervalMs: DEFAULT_TELEMETRY_INTERVAL_MS,
  maxDurationMs: DEFAULT_MAX_DURATION_MS,
};

export function parseSimulationConfig(value: unknown): SimulationConfig {
  return simulationConfigSchema.parse(value);
}

export function parseSimulationResult(value: unknown): SimulationResult {
  return simulationResultSchema.parse(value);
}
