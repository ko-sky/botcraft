export type {
  SimulationExecutionContext,
  SimulationInput,
} from "./context/simulationContextTypes.js";
export { createSimulationContext } from "./context/createSimulationContext.js";
export type { SimulationEngine, SimulationEngineResult } from "./engine/SimulationEngine.js";
export {
  DriveDistanceSimulationEngine,
  runDriveDistanceSimulation,
} from "./engine/runSimulation.js";
export {
  loadAndValidateReferenceDrive10mModuleScript,
  loadModuleScriptFromJson,
  loadReferenceDrive10mModuleScript,
  ModuleScriptValidationError,
  parseAndValidateModuleScript,
  REFERENCE_DRIVE_10M_MOTOR_SCRIPT_PATH,
} from "./input/loadModuleScript.js";
export {
  loadAndValidateReferenceDrive10mMotorScript,
  loadMvpMotorScriptFromJson,
  loadReferenceDrive10mMotorScript,
  parseAndValidateMvpMotorScriptInput,
} from "./input/loadMvpMotorScript.js";
export type {
  MvpMotorModuleId,
  MvpMotorRotateCommand,
  MvpMotorScriptInput,
} from "./input/mvpMotorScriptInput.js";
export { normalizeMvpMotorScriptJson } from "./input/normalizeMvpMotorScriptJson.js";
export type { MvpMotorScriptValidationIssue } from "./input/validateMvpMotorScript.js";
export {
  assertValidMvpMotorScriptInput,
  MvpMotorScriptValidationError,
  validateMvpMotorScriptInput,
} from "./input/validateMvpMotorScript.js";
export { runReferenceDrive10mSimulation } from "./reference/runReferenceDrive10mSimulation.js";
export type {
  DriveDistanceRunOutcome,
  SimTelemetryDetail,
} from "./result/buildSimulationResult.js";
export {
  buildDriveDistanceRunOutcome,
  evaluateFailureReason,
  evaluateMissionStatus,
  isWithinTargetBand,
} from "./result/buildSimulationResult.js";
