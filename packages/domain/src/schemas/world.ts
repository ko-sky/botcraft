import { z } from "zod";

export const targetDistanceLineSchema = z.object({
  type: z.literal("target_distance_line"),
  axis: z.literal("x"),
  distanceMeters: z.number().positive(),
  toleranceMeters: z.number().nonnegative(),
});

export const worldDefinitionSchema = z.object({
  type: z.literal("flat_2d"),
  startPosition: z.object({
    x: z.number(),
    y: z.number(),
  }),
  initialHeadingRad: z.number(),
  targets: z.array(targetDistanceLineSchema).min(1),
});

export type TargetDistanceLine = z.infer<typeof targetDistanceLineSchema>;
export type WorldDefinition = z.infer<typeof worldDefinitionSchema>;

export function parseWorldDefinition(value: unknown): WorldDefinition {
  return worldDefinitionSchema.parse(value);
}
