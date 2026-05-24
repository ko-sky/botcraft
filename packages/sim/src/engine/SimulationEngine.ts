import type { SimulationResult, TelemetryPoint } from "@modubot/domain";

import type { SimulationExecutionContext } from "../context/simulationContextTypes.js";
import type { SimTelemetryDetail } from "../result/buildSimulationResult.js";

/** Output of a simulation engine run. */
export type SimulationEngineResult = {
  result: SimulationResult;
  telemetry: TelemetryPoint[];
  telemetryDetails: SimTelemetryDetail[];
  toleranceMeters: number;
  batteryUsedPercent: number;
  reason?: string;
};

/** Deterministic simulation engine contract. */
export interface SimulationEngine {
  run(context: SimulationExecutionContext): SimulationEngineResult;
}
