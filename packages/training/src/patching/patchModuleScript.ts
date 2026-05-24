import type { RobotDefinition, ValidationIssue } from "@modubot/domain";
import { validateModuleScript, type ModuleScript } from "@modubot/dsl";

import type { TrainingIssue } from "../schemas/issues.js";
import type { TrainingMetrics } from "../schemas/metrics.js";
import { moduleScriptPatchResultSchema, type ModuleScriptPatchResult } from "../schemas/patch.js";
import { applyDurationPatchToScript } from "./applyDurationPatch.js";
import { DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID } from "./constants.js";
import { computeDurationPatchScale, formatDurationPatchReason } from "./computeDurationScale.js";

const PATCH_REJECTED_REASON = "Patch rejected: resulting script failed DSL validation.";

function mapValidationIssues(issues: ValidationIssue[]): TrainingIssue[] {
  return issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    ...(issue.path !== undefined ? { path: issue.path } : {}),
  }));
}

function buildPatchResult(params: {
  status: ModuleScriptPatchResult["status"];
  originalScript: ModuleScript;
  patchedScript: ModuleScript;
  patches: ModuleScriptPatchResult["patches"];
  patchReason: string;
  validationResult: ModuleScriptPatchResult["validationResult"];
  issues?: TrainingIssue[];
  durationScaleFactor?: number;
}): ModuleScriptPatchResult {
  const result: ModuleScriptPatchResult = {
    status: params.status,
    strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
    originalScript: params.originalScript,
    patchedScript: params.patchedScript,
    patches: params.patches,
    patchReason: params.patchReason,
    validationResult: params.validationResult,
    issues: params.issues ?? [],
    ...(params.durationScaleFactor !== undefined
      ? { durationScaleFactor: params.durationScaleFactor }
      : {}),
  };

  return moduleScriptPatchResultSchema.parse(result);
}

/**
 * Proposes a patched {@link ModuleScript} from a previous run's physical metrics.
 * Does not run simulation — validation only.
 */
export function patchModuleScriptFromMetrics(params: {
  script: ModuleScript;
  metrics: TrainingMetrics;
  robot: RobotDefinition;
  patchSequence?: number;
}): ModuleScriptPatchResult {
  const originalValidation = validateModuleScript(params.script, params.robot);

  if (!originalValidation.ok) {
    return buildPatchResult({
      status: "rejected",
      originalScript: params.script,
      patchedScript: params.script,
      patches: [],
      patchReason: PATCH_REJECTED_REASON,
      validationResult: originalValidation,
      issues: mapValidationIssues(originalValidation.issues),
    });
  }

  const durationScaleFactor = computeDurationPatchScale(params.metrics);

  if (durationScaleFactor === 1) {
    return buildPatchResult({
      status: "no_patch",
      originalScript: params.script,
      patchedScript: params.script,
      patches: [],
      patchReason: formatDurationPatchReason(params.metrics.distanceDeviation, durationScaleFactor),
      validationResult: { ok: true },
      durationScaleFactor,
    });
  }

  const suffix = params.patchSequence !== undefined ? `_p${params.patchSequence}` : undefined;
  const { patchedScript, patches } = applyDurationPatchToScript({
    script: params.script,
    scaleFactor: durationScaleFactor,
    ...(suffix !== undefined ? { scriptIdSuffix: suffix, versionSuffix: suffix } : {}),
  });

  const patchedValidation = validateModuleScript(patchedScript, params.robot);

  if (!patchedValidation.ok) {
    return buildPatchResult({
      status: "rejected",
      originalScript: params.script,
      patchedScript,
      patches,
      patchReason: PATCH_REJECTED_REASON,
      validationResult: patchedValidation,
      issues: mapValidationIssues(patchedValidation.issues),
      durationScaleFactor,
    });
  }

  return buildPatchResult({
    status: "patched",
    originalScript: params.script,
    patchedScript,
    patches,
    patchReason: formatDurationPatchReason(params.metrics.distanceDeviation, durationScaleFactor),
    validationResult: patchedValidation,
    durationScaleFactor,
  });
}

/** @deprecated Use {@link patchModuleScriptFromMetrics} — shorter alias. */
export const patchModuleScript = patchModuleScriptFromMetrics;
