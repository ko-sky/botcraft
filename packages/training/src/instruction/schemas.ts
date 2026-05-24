import { simulationResultStatusSchema } from "@modubot/domain";
import { moduleScriptSchema } from "@modubot/dsl";
import { z } from "zod";

import { trainingScoreSchema } from "../schemas/score.js";
import { instructionValidationStateSchema } from "../schemas/instructionPatchView.js";

export {
  instructionPatchChangeSchema,
  instructionPatchSchema,
  instructionPatchSourceSchema,
  instructionValidationStateSchema,
  type InstructionPatch,
  type InstructionPatchChange,
  type InstructionPatchSource,
  type InstructionValidationState,
} from "../schemas/instructionPatchView.js";

/**
 * Instruction-oriented view of a validated {@link ModuleScript}.
 * The executable artifact remains `script` — no parallel runtime format.
 */
export const instructionCandidateSchema = z.object({
  script: moduleScriptSchema,
  versionLabel: z.string().min(1),
  validationState: instructionValidationStateSchema,
});

export type InstructionCandidate = z.infer<typeof instructionCandidateSchema>;

/** Lightweight simulation outcome reference for versioning and best-known selection. */
export const simulationOutcomeRefSchema = z.object({
  runId: z.string().min(1),
  runIndex: z.number().int().nonnegative(),
  missionStatus: simulationResultStatusSchema,
  actualDistanceMeters: z.number().nonnegative(),
  errorMeters: z.number(),
  absoluteDistanceErrorMeters: z.number().nonnegative(),
});

export type SimulationOutcomeRef = z.infer<typeof simulationOutcomeRefSchema>;

/** One evaluated instruction revision in a training session. */
export const instructionVersionSchema = z.object({
  versionId: z.string().min(1),
  versionLabel: z.string().min(1),
  runIndex: z.number().int().nonnegative(),
  candidate: instructionCandidateSchema,
  simulationOutcome: simulationOutcomeRefSchema,
  score: trainingScoreSchema,
});

export type InstructionVersion = z.infer<typeof instructionVersionSchema>;

/** Winning instruction after best-run selection (maps from `bestScript` + `bestRun`). */
export const bestKnownInstructionSchema = z.object({
  candidate: instructionCandidateSchema,
  selectedRunId: z.string().min(1),
  runIndex: z.number().int().nonnegative(),
  selectionReason: z.string().min(1),
  simulationOutcome: simulationOutcomeRefSchema,
});

export type BestKnownInstruction = z.infer<typeof bestKnownInstructionSchema>;

/** Read-only instruction-oriented session view — additive; does not replace loop types. */
export const instructionSessionViewSchema = z.object({
  initialCandidate: instructionCandidateSchema,
  versions: z.array(instructionVersionSchema).min(1),
  bestKnown: bestKnownInstructionSchema.nullable(),
});

export type InstructionSessionView = z.infer<typeof instructionSessionViewSchema>;

export function parseInstructionCandidate(value: unknown): InstructionCandidate {
  return instructionCandidateSchema.parse(value);
}

export function parseInstructionSessionView(value: unknown): InstructionSessionView {
  return instructionSessionViewSchema.parse(value);
}
