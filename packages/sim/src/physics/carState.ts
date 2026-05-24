export type CarSimulationState = {
  timeMs: number;
  x: number;
  y: number;
  headingRad: number;
  velocityMps: number;
  leftMotorSpeed: number;
  rightMotorSpeed: number;
  batteryRemainingWh: number;
  distanceTravelledMeters: number;
};

export type SimulationStopReason =
  | "script_complete"
  | "max_duration"
  | "battery_depleted"
  | "target_band_reached";
