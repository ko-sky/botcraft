import type { RobotDefinition, ValidationIssue } from "@modubot/domain";
import { validateModuleScript, type ModuleScript } from "@modubot/dsl";

import { buildModuleScriptPatchResult } from "../buildPatchResult.js";
import { applyDurationPatchToScript } from "../applyDurationPatch.js";
import { DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID } from "../constants.js";
import { computeDurationPatchScale, formatDurationPatchReason } from "../computeDurationScale.js";
import type { TrainingIssue } from "../../schemas/issues.js";
import type { TrainingMetrics } from "../../schemas/metrics.js";
import type { ModuleScriptPatchResult } from "../../schemas/patch.js";
import type { InstructionPatchStrategy, InstructionPatchStrategyContext } from "./types.js";

const PATCH_REJECTED_REASON = "Patch rejected: resulting script failed DSL validation.";

function mapValidationIssues(issues: ValidationIssue[]): TrainingIssue[] {
  return issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    ...(issue.path !== undefined ? { path: issue.path } : {}),
  }));
}

/** Motor instruction patch: proportional durationMs scale from drive-distance run metrics. */
export function proposeDriveDistanceDurationPatch(
  params: InstructionPatchStrategyContext,
): ModuleScriptPatchResult {
  const originalValidation = validateModuleScript(params.script, params.robot);

  if (!originalValidation.ok) {
    return buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
      patchSource: "heuristic_optimizer",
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
    return buildModuleScriptPatchResult({
      status: "no_patch",
      strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
      patchSource: "heuristic_optimizer",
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
    return buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
      patchSource: "heuristic_optimizer",
      originalScript: params.script,
      patchedScript,
      patches,
      patchReason: PATCH_REJECTED_REASON,
      validationResult: patchedValidation,
      issues: mapValidationIssues(patchedValidation.issues),
      durationScaleFactor,
    });
  }

  return buildModuleScriptPatchResult({
    status: "patched",
    strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
    patchSource: "heuristic_optimizer",
    originalScript: params.script,
    patchedScript,
    patches,
    patchReason: formatDurationPatchReason(params.metrics.distanceDeviation, durationScaleFactor),
    validationResult: patchedValidation,
    durationScaleFactor,
  });
}

export const driveDistanceDurationPatchStrategy = {
  strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
  patchSource: "heuristic_optimizer",
  description: "Drive-distance motor duration heuristic (EPIC-07)",
  proposePatch: proposeDriveDistanceDurationPatch,
} satisfies InstructionPatchStrategy;

/** @deprecated Use {@link proposeDriveDistanceDurationPatch} via strategy — EPIC-07 alias. */
export function patchModuleScriptFromMetrics(params: {
  script: ModuleScript;
  metrics: TrainingMetrics;
  robot: RobotDefinition;
  patchSequence?: number;
}): ModuleScriptPatchResult {
  return driveDistanceDurationPatchStrategy.proposePatch(params);
}

/** @deprecated Use {@link patchModuleScriptFromMetrics}. */
export const patchModuleScript = patchModuleScriptFromMetrics;
