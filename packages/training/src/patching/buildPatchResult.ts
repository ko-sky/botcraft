import type { ValidationResult } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

import { toInstructionPatchChange, validationStateFromResult } from "../instruction/adapters.js";
import { resolveInstructionPatchSource } from "../instruction/adapters.js";
import type {
  InstructionPatchPhaseEvidence,
  InstructionPatchSource,
} from "../schemas/instructionPatchView.js";
import { instructionPatchSchema } from "../schemas/instructionPatchView.js";
import type { TrainingIssue } from "../schemas/issues.js";
import {
  moduleScriptPatchResultSchema,
  type ModuleScriptPatchResult,
  type ScriptPatch,
} from "../schemas/patch.js";

/** Builds a {@link ModuleScriptPatchResult} with instruction-oriented metadata attached. */
export function buildModuleScriptPatchResult(params: {
  status: ModuleScriptPatchResult["status"];
  strategyId: string;
  patchSource?: InstructionPatchSource;
  originalScript: ModuleScript;
  patchedScript: ModuleScript;
  patches: ScriptPatch[];
  patchReason: string;
  validationResult: ValidationResult;
  issues?: TrainingIssue[];
  durationScaleFactor?: number;
  phaseEvidence?: InstructionPatchPhaseEvidence;
}): ModuleScriptPatchResult {
  const patchSource = params.patchSource ?? resolveInstructionPatchSource(params.strategyId);

  const instructionPatch = instructionPatchSchema.parse({
    source: patchSource,
    strategyId: params.strategyId,
    status: params.status,
    validationState: validationStateFromResult(params.validationResult.ok),
    rationale: params.patchReason,
    changes: params.patches.map(toInstructionPatchChange),
    ...(params.phaseEvidence !== undefined ? { phaseEvidence: params.phaseEvidence } : {}),
  });

  return moduleScriptPatchResultSchema.parse({
    status: params.status,
    strategyId: params.strategyId,
    patchSource,
    originalScript: params.originalScript,
    patchedScript: params.patchedScript,
    patches: params.patches,
    patchReason: params.patchReason,
    validationResult: params.validationResult,
    issues: params.issues ?? [],
    instructionPatch,
    ...(params.durationScaleFactor !== undefined
      ? { durationScaleFactor: params.durationScaleFactor }
      : {}),
  });
}
