import { z } from "zod";

import { moduleScriptPatchStatusSchema, scriptPatchAxisSchema } from "./patchCore.js";

export const instructionPatchSourceSchema = z.enum([
  "initial_compiler",
  "heuristic_optimizer",
  "manual_correction",
  "ai_controller",
  "physical_bracket_recovery",
  "phase_recovery",
]);

export type InstructionPatchSource = z.infer<typeof instructionPatchSourceSchema>;

export const instructionValidationStateSchema = z.enum(["pending", "validated", "rejected"]);

export type InstructionValidationState = z.infer<typeof instructionValidationStateSchema>;

export const instructionPatchChangeSchema = z.object({
  moduleId: z.string().min(1),
  commandIndex: z.number().int().nonnegative().optional(),
  field: scriptPatchAxisSchema,
  previousValue: z.number(),
  nextValue: z.number(),
  scaleFactor: z.number().positive().optional(),
});

export type InstructionPatchChange = z.infer<typeof instructionPatchChangeSchema>;

export const instructionPatchPhaseEvidenceSchema = z.object({
  patchedPhase: z.enum(["differential_turn", "drive_forward"]),
  frozenPhase: z.enum(["differential_turn", "drive_forward"]).optional(),
  headingGate: z.enum(["accepted", "rejected"]),
  headingErrorDeg: z.number().nonnegative(),
  scaleFactor: z.number().positive().optional(),
});

export type InstructionPatchPhaseEvidence = z.infer<typeof instructionPatchPhaseEvidenceSchema>;

export const instructionPatchSchema = z.object({
  source: instructionPatchSourceSchema,
  strategyId: z.string().min(1),
  status: moduleScriptPatchStatusSchema,
  validationState: instructionValidationStateSchema,
  rationale: z.string().min(1),
  changes: z.array(instructionPatchChangeSchema),
  phaseEvidence: instructionPatchPhaseEvidenceSchema.optional(),
});

export type InstructionPatch = z.infer<typeof instructionPatchSchema>;

export function parseInstructionPatch(value: unknown): InstructionPatch {
  return instructionPatchSchema.parse(value);
}
