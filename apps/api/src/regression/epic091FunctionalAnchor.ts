/**
 * EPIC-09.1 Stream E — frozen functional acceptance anchors for local_ai drive 10 m.
 * Update only when physical mission acceptance criteria intentionally change.
 */
export const EPIC091_FUNCTIONAL_ANCHOR = {
  missionText: "drive 10 meters",
  trainingStrategy: "local_ai" as const,
  maxRuns: 10,
  /** Observed pre-recovery best actual from EPIC-09.1 diagnosis (m). */
  failedBestActualMeters: 7.578,
  /** MVP tolerance band for drive 10 m mission success. */
  targetActualMinMeters: 9.8,
  targetActualMaxMeters: 10.2,
  /** First AI scale that lands at ~7.578 m from baseline undershoot. */
  observedAiScale: 37_466 / 14_000,
} as const;
