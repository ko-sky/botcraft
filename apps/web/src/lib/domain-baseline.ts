import {
  drive10mMissionDefinition,
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  simpleCarV1RobotDefinition,
} from "@modubot/domain";

/** MVP module labels shown on the domain readiness screen. */
export const mvpModuleLabels = ["left motor", "right motor", "battery", "chassis"] as const;

export const domainBaseline = {
  robot: simpleCarV1RobotDefinition,
  mission: drive10mMissionDefinition,
  intent: drive10mMissionIntent,
  world: drive10mWorldDefinition,
  simulationConfig: drive10mSimulationConfig,
} as const;

export function formatDistanceMeters(value: number): string {
  return `${value}m`;
}

export function formatToleranceMeters(value: number): string {
  return `±${value}m`;
}

export function formatModuleLabel(moduleId: string): string {
  return moduleId.replaceAll("_", " ");
}
