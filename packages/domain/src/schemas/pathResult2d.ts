import { z } from "zod";

import { pose2dSchema, targetPointSchema } from "./world2d.js";

export const pathSegmentKindSchema = z.enum(["rotate_in_place", "straight_drive"]);

/** One leg of a naive direct path (rotate to face target, then drive straight). */
export const pathSegment2dSchema = z.object({
  kind: pathSegmentKindSchema,
  distanceMeters: z.number().nonnegative().optional(),
  headingRad: z.number().optional(),
  /** Signed turn angle (rad) for rotate_in_place segments — positive = counterclockwise. */
  turnAngleRad: z.number().optional(),
});

/** Planned direct path from start pose to target — no obstacle avoidance. */
export const pathResult2dSchema = z.object({
  kind: z.literal("direct_path"),
  startPose: pose2dSchema,
  target: targetPointSchema,
  segments: z.array(pathSegment2dSchema).min(1),
  totalDistanceMeters: z.number().nonnegative(),
  distanceToTargetMeters: z.number().nonnegative(),
});

export type PathSegmentKind = z.infer<typeof pathSegmentKindSchema>;
export type PathSegment2D = z.infer<typeof pathSegment2dSchema>;
export type PathResult2D = z.infer<typeof pathResult2dSchema>;

export function parsePathResult2D(value: unknown): PathResult2D {
  return pathResult2dSchema.parse(value);
}
