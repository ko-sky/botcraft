import { z } from "zod";

/** Distance-to-target evaluation for a reach-point mission attempt. */
export const reachPointOutcomeSchema = z.object({
  distanceToTargetMeters: z.number().nonnegative(),
  withinSuccessRadius: z.boolean(),
  absoluteDistanceErrorMeters: z.number().nonnegative(),
  signedDistanceErrorMeters: z.number(),
});

export type ReachPointOutcome = z.infer<typeof reachPointOutcomeSchema>;

export function parseReachPointOutcome(value: unknown): ReachPointOutcome {
  return reachPointOutcomeSchema.parse(value);
}
