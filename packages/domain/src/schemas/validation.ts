import { z } from "zod";

export const validationIssueSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  path: z.string().optional(),
});

export const validationResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    issues: z.array(validationIssueSchema).min(1),
  }),
]);

export type ValidationIssue = z.infer<typeof validationIssueSchema>;
export type ValidationResult = z.infer<typeof validationResultSchema>;

export function parseValidationResult(value: unknown): ValidationResult {
  return validationResultSchema.parse(value);
}
