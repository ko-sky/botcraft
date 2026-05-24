import { z } from "zod";

export const driveDistanceMissionIntentSchema = z.object({
  type: z.literal("drive_distance"),
  direction: z.enum(["forward", "backward"]),
  distanceMeters: z.number().positive(),
  toleranceMeters: z.number().nonnegative(),
});

/** MVP supports a single mission intent variant. */
export const missionIntentSchema = driveDistanceMissionIntentSchema;

export const missionDefinitionSchema = z.object({
  missionId: z.string().min(1),
  sourceText: z.string().min(1),
  intent: missionIntentSchema,
});

export type DriveDistanceMissionIntent = z.infer<typeof driveDistanceMissionIntentSchema>;
export type MissionIntent = z.infer<typeof missionIntentSchema>;
export type MissionDefinition = z.infer<typeof missionDefinitionSchema>;

export function parseMissionIntent(value: unknown): MissionIntent {
  return missionIntentSchema.parse(value);
}

export function parseMissionDefinition(value: unknown): MissionDefinition {
  return missionDefinitionSchema.parse(value);
}
