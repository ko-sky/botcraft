/**
 * EPIC-09.2 — frozen functional acceptance anchors for long-distance segmentation.
 */
export const EPIC092_FUNCTIONAL_ANCHOR = {
  missionText: "drive 100 meters",
  targetDistanceMeters: 100,
  toleranceMeters: 0.2,
  targetActualMinMeters: 99.8,
  targetActualMaxMeters: 100.2,
  maxRuns: 10,
  minSegmentCount: 2,
  maxSegmentDurationMs: 120_000,
} as const;
