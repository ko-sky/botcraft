import { z } from "zod";

import { pose2dSchema, targetPointSchema } from "./world2d.js";

export const driveDistanceMissionIntentSchema = z.object({
  type: z.literal("drive_distance"),
  direction: z.enum(["forward", "backward"]),
  distanceMeters: z.number().positive(),
  toleranceMeters: z.number().nonnegative(),
});

export const reachPointMissionIntentSchema = z.object({
  type: z.literal("reach_point_2d"),
  target: targetPointSchema,
  startPose: pose2dSchema.optional(),
  toleranceMeters: z.number().nonnegative(),
});

/** Discriminated union — drive_distance (EPIC-07) + reach_point_2d (EPIC-10). */
export const missionIntentSchema = z.discriminatedUnion("type", [
  driveDistanceMissionIntentSchema,
  reachPointMissionIntentSchema,
]);

export const missionDefinitionSchema = z.object({
  missionId: z.string().min(1),
  sourceText: z.string().min(1),
  intent: missionIntentSchema,
});

export type DriveDistanceMissionIntent = z.infer<typeof driveDistanceMissionIntentSchema>;
export type ReachPointMissionIntent = z.infer<typeof reachPointMissionIntentSchema>;
export type MissionIntent = z.infer<typeof missionIntentSchema>;
export type MissionDefinition = z.infer<typeof missionDefinitionSchema>;

export function isDriveDistanceMissionIntent(
  intent: MissionIntent,
): intent is DriveDistanceMissionIntent {
  return intent.type === "drive_distance";
}

export function isReachPointMissionIntent(
  intent: MissionIntent,
): intent is ReachPointMissionIntent {
  return intent.type === "reach_point_2d";
}

export function parseMissionIntent(value: unknown): MissionIntent {
  return missionIntentSchema.parse(value);
}

export function parseReachPointMissionIntent(value: unknown): ReachPointMissionIntent {
  return reachPointMissionIntentSchema.parse(value);
}

export function parseMissionDefinition(value: unknown): MissionDefinition {
  return missionDefinitionSchema.parse(value);
}
