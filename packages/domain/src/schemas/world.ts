import { z } from "zod";

import { targetPointSchema } from "./world2d.js";

export const targetDistanceLineSchema = z.object({
  type: z.literal("target_distance_line"),
  axis: z.literal("x"),
  distanceMeters: z.number().positive(),
  toleranceMeters: z.number().nonnegative(),
});

export const targetPointWorldTargetSchema = targetPointSchema.pick({ x: true, y: true }).extend({
  type: z.literal("target_point"),
  toleranceMeters: z.number().nonnegative(),
});

export const worldTargetSchema = z.discriminatedUnion("type", [
  targetDistanceLineSchema,
  targetPointWorldTargetSchema,
]);

export const worldDefinitionSchema = z.object({
  type: z.literal("flat_2d"),
  startPosition: z.object({
    x: z.number(),
    y: z.number(),
  }),
  initialHeadingRad: z.number(),
  targets: z.array(worldTargetSchema).min(1),
});

export type TargetDistanceLine = z.infer<typeof targetDistanceLineSchema>;
export type TargetPointWorldTarget = z.infer<typeof targetPointWorldTargetSchema>;
export type WorldTarget = z.infer<typeof worldTargetSchema>;
export type WorldDefinition = z.infer<typeof worldDefinitionSchema>;

export function parseWorldDefinition(value: unknown): WorldDefinition {
  return worldDefinitionSchema.parse(value);
}
