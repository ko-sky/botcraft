import { validationResultSchema } from "@modubot/domain";
import { moduleScriptSchema } from "@modubot/dsl";
import { z } from "zod";

import { trainingIssueSchema } from "./issues.js";

export const scriptPatchAxisSchema = z.enum(["durationMs", "speed"]);

export type ScriptPatchAxis = z.infer<typeof scriptPatchAxisSchema>;

/** One applied change to a motor command parameter. */
export const scriptPatchSchema = z.object({
  axis: scriptPatchAxisSchema,
  moduleId: z.string().min(1),
  previousValue: z.number(),
  nextValue: z.number(),
  scaleFactor: z.number().positive().optional(),
});

export type ScriptPatch = z.infer<typeof scriptPatchSchema>;

export const moduleScriptPatchStatusSchema = z.enum(["patched", "no_patch", "rejected"]);

export type ModuleScriptPatchStatus = z.infer<typeof moduleScriptPatchStatusSchema>;

/** Result of a deterministic patch attempt against a module script. */
export const moduleScriptPatchResultSchema = z.object({
  status: moduleScriptPatchStatusSchema,
  strategyId: z.string().min(1),
  originalScript: moduleScriptSchema,
  patchedScript: moduleScriptSchema,
  patches: z.array(scriptPatchSchema),
  patchReason: z.string().min(1),
  validationResult: validationResultSchema,
  issues: z.array(trainingIssueSchema),
  durationScaleFactor: z.number().positive().optional(),
});

export type ModuleScriptPatchResult = z.infer<typeof moduleScriptPatchResultSchema>;

export function parseModuleScriptPatchResult(value: unknown): ModuleScriptPatchResult {
  return moduleScriptPatchResultSchema.parse(value);
}
