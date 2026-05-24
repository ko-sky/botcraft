/**
 * Read-only sample from @modubot/sim golden fixture (Stream D).
 * Duplicated here so the web app does not depend on @modubot/sim or call simulation APIs.
 */
export const referenceDrive10mSampleResult = {
  status: "failed" as const,
  targetDistanceMeters: 10,
  actualDistanceMeters: 2.8324599364765253,
  errorMeters: -7.167540063523475,
  durationMs: 14_000,
  batteryUsedWh: 0.9800000000002029,
  telemetryLength: 876,
  reason: "Undershoot: travelled 2.832 m, below success band minimum 9.8 m.",
};

export const simulationReadiness = {
  coreStatus: "ready" as const,
  engine: "deterministic fixed-step MVP engine",
  input: "reference motor script (drive_10m_initial)",
  output: "SimulationResult + TelemetryPoint[]",
  nextEpic: "EPIC-07 — Training Loop / Script Optimizer",
  package: "@modubot/sim",
} as const;

export function formatSampleMeters(value: number, digits = 2): string {
  return `${value.toFixed(digits)} m`;
}

export function formatSampleDurationMs(value: number): string {
  return `${(value / 1000).toFixed(1)} s`;
}
