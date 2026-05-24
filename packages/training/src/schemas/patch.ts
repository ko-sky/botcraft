import { validationResultSchema } from "@modubot/domain";
import { moduleScriptSchema } from "@modubot/dsl";
import { z } from "zod";

import { instructionPatchSchema, instructionPatchSourceSchema } from "./instructionPatchView.js";
import { trainingIssueSchema } from "./issues.js";
import { moduleScriptPatchStatusSchema, scriptPatchAxisSchema } from "./patchCore.js";

export { moduleScriptPatchStatusSchema, scriptPatchAxisSchema } from "./patchCore.js";
export type { ModuleScriptPatchStatus, ScriptPatchAxis } from "./patchCore.js";

/** One applied change to a motor command parameter (motor instruction patch target). */
export const scriptPatchSchema = z.object({
  axis: scriptPatchAxisSchema,
  moduleId: z.string().min(1),
  commandIndex: z.number().int().nonnegative().optional(),
  previousValue: z.number(),
  nextValue: z.number(),
  scaleFactor: z.number().positive().optional(),
});

export type ScriptPatch = z.infer<typeof scriptPatchSchema>;

/** Result of a deterministic patch attempt against a module script. */
export const moduleScriptPatchResultSchema = z.object({
  status: moduleScriptPatchStatusSchema,
  strategyId: z.string().min(1),
  /** Instruction patch origin — heuristic for EPIC-07 duration strategy. */
  patchSource: instructionPatchSourceSchema,
  originalScript: moduleScriptSchema,
  /** Resulting instruction candidate when patch applies (same as patchedScript). */
  patchedScript: moduleScriptSchema,
  patches: z.array(scriptPatchSchema),
  /** Human-readable instruction update explanation (undershoot/overshoot rationale). */
  patchReason: z.string().min(1),
  validationResult: validationResultSchema,
  issues: z.array(trainingIssueSchema),
  durationScaleFactor: z.number().positive().optional(),
  /** Instruction-oriented view of this patch (Stream D). */
  instructionPatch: instructionPatchSchema,
});

export type ModuleScriptPatchResult = z.infer<typeof moduleScriptPatchResultSchema>;

export function parseModuleScriptPatchResult(value: unknown): ModuleScriptPatchResult {
  return moduleScriptPatchResultSchema.parse(value);
}
