import { z } from "zod";

/** Structured training/optimizer diagnostic. */
export const trainingIssueSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  path: z.string().optional(),
  runIndex: z.number().int().nonnegative().optional(),
});

export type TrainingIssue = z.infer<typeof trainingIssueSchema>;

export function parseTrainingIssue(value: unknown): TrainingIssue {
  return trainingIssueSchema.parse(value);
}
