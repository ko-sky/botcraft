import { z } from "zod";

import { pose2dSchema, targetPointSchema } from "./world2d.js";

/** Per-attempt geometry for reach_point_2d missions (EPIC-10.1). */
export const reachPointAttemptMetricsSchema = z.object({
  startPose: pose2dSchema,
  targetPoint: targetPointSchema,
  desiredHeadingRad: z.number(),
  plannedTurnAngleRad: z.number(),
  actualFinalHeadingRad: z.number(),
  headingErrorRad: z.number(),
  plannedDriveDistanceMeters: z.number().nonnegative(),
  travelledDistanceMeters: z.number().nonnegative(),
  alongTrackProgressMeters: z.number(),
  crossTrackErrorMeters: z.number(),
  finalPosition: z.object({ x: z.number(), y: z.number() }),
  finalDistanceToTargetMeters: z.number().nonnegative(),
  successRadiusMeters: z.number().nonnegative(),
  targetReached: z.boolean(),
});

export type ReachPointAttemptMetrics = z.infer<typeof reachPointAttemptMetricsSchema>;

export function parseReachPointAttemptMetrics(value: unknown): ReachPointAttemptMetrics {
  return reachPointAttemptMetricsSchema.parse(value);
}
