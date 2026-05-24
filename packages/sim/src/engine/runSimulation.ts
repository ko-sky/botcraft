import { createSimulationContext } from "../context/createSimulationContext.js";
import type { SimulationExecutionContext } from "../context/simulationContextTypes.js";
import type { SimulationInput } from "../context/simulationContextTypes.js";
import { simulateDriveDistance } from "../physics/simulateDriveDistance.js";
import type { DriveDistanceRunOutcome } from "../result/buildSimulationResult.js";
import type { SimulationEngine, SimulationEngineResult } from "./SimulationEngine.js";

export class DriveDistanceSimulationEngine implements SimulationEngine {
  run(context: SimulationExecutionContext): SimulationEngineResult {
    return mapOutcome(simulateDriveDistance(context));
  }
}

function mapOutcome(outcome: DriveDistanceRunOutcome): SimulationEngineResult {
  return {
    result: outcome.result,
    telemetry: outcome.telemetry,
    telemetryDetails: outcome.telemetryDetails,
    toleranceMeters: outcome.toleranceMeters,
    batteryUsedPercent: outcome.batteryUsedPercent,
    ...(outcome.reason !== undefined ? { reason: outcome.reason } : {}),
  };
}

const defaultEngine = new DriveDistanceSimulationEngine();

/** Runs a drive-distance simulation using domain contracts and interim motor script input. */
export function runDriveDistanceSimulation(input: SimulationInput): SimulationEngineResult {
  const context = createSimulationContext(input);
  return defaultEngine.run(context);
}

export { createSimulationContext };
