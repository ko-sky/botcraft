import { z } from "zod";

/** Robot position and heading on the 2D map. */
export const pose2dSchema = z.object({
  x: z.number(),
  y: z.number(),
  headingRad: z.number(),
});

/** User-selected goal on the 2D map. */
export const targetPointSchema = z.object({
  x: z.number(),
  y: z.number(),
  label: z.string().min(1).optional(),
});

/** Top-down simulation bounds for target missions (no obstacles in MVP). */
export const world2dSchema = z.object({
  worldId: z.string().min(1),
  widthMeters: z.number().positive(),
  heightMeters: z.number().positive(),
  origin: z.object({
    x: z.number(),
    y: z.number(),
  }),
});

export type Pose2D = z.infer<typeof pose2dSchema>;
export type TargetPoint = z.infer<typeof targetPointSchema>;
export type World2D = z.infer<typeof world2dSchema>;

export function parsePose2D(value: unknown): Pose2D {
  return pose2dSchema.parse(value);
}

export function parseTargetPoint(value: unknown): TargetPoint {
  return targetPointSchema.parse(value);
}

export function parseWorld2D(value: unknown): World2D {
  return world2dSchema.parse(value);
}
