import { simulationResultStatusSchema } from "@modubot/domain";
import { z } from "zod";

import { trainingScoreSchema } from "./score.js";

/** Result of deterministic best-run selection across a session. */
export const bestRunSelectionSchema = z.object({
  runId: z.string().min(1),
  runIndex: z.number().int().nonnegative(),
  scriptVersion: z.string().min(1),
  score: trainingScoreSchema,
  missionStatus: simulationResultStatusSchema,
  selectionReason: z.string().min(1),
});

export type BestRunSelection = z.infer<typeof bestRunSelectionSchema>;

export function parseBestRunSelection(value: unknown): BestRunSelection {
  return bestRunSelectionSchema.parse(value);
}
