import type { RobotDefinition } from "@modubot/domain";
import { validateModuleScript, type ModuleScript } from "@modubot/dsl";

import { buildModuleScriptPatchResult } from "../buildPatchResult.js";
import type { TrainingIssue } from "../../schemas/issues.js";
import type { ModuleScriptPatchResult } from "../../schemas/patch.js";
import type { TrainingRun } from "../../schemas/run.js";
import { BRACKET_RECOVERY_PATCH_REASON, BRACKET_RECOVERY_STRATEGY_ID } from "./constants.js";
import { findDurationBracket, type DurationBracket } from "./findDurationBracket.js";
import { interpolateDurationForTarget } from "./interpolateDurationForTarget.js";
import { applyAbsoluteDurationPatchToScript } from "./applyAbsoluteDurationPatch.js";
import { meanMotorDurationMs } from "./motorPattern.js";

const PATCH_REJECTED_REASON = "Patch rejected: resulting script failed DSL validation.";

export type ProposeBracketRecoveryPatchParams = {
  script: ModuleScript;
  robot: RobotDefinition;
  runs: readonly TrainingRun[];
  targetDistanceMeters: number;
  patchSequence?: number;
  bracket?: DurationBracket | null;
};

export function proposeBracketRecoveryPatch(
  params: ProposeBracketRecoveryPatchParams,
): ModuleScriptPatchResult | null {
  const bracket =
    params.bracket ??
    findDurationBracket({
      runs: params.runs,
      targetDistanceMeters: params.targetDistanceMeters,
    });

  if (bracket === null) {
    return null;
  }

  const originalValidation = validateModuleScript(params.script, params.robot);

  if (!originalValidation.ok) {
    return buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: BRACKET_RECOVERY_STRATEGY_ID,
      patchSource: "physical_bracket_recovery",
      originalScript: params.script,
      patchedScript: params.script,
      patches: [],
      patchReason: PATCH_REJECTED_REASON,
      validationResult: originalValidation,
      issues: originalValidation.issues.map((issue) => ({
        code: issue.code,
        message: issue.message,
        ...(issue.path !== undefined ? { path: issue.path } : {}),
      })),
    });
  }

  const targetDurationMs = interpolateDurationForTarget({
    bracket,
    targetDistanceMeters: params.targetDistanceMeters,
  });

  const currentDuration = meanMotorDurationMs(params.script);
  const scaleFactor = currentDuration > 0 ? targetDurationMs / currentDuration : undefined;

  const suffix = params.patchSequence !== undefined ? `_br${params.patchSequence}` : undefined;

  const { patchedScript, patches } = applyAbsoluteDurationPatchToScript({
    script: params.script,
    targetDurationMs,
    ...(suffix !== undefined ? { scriptIdSuffix: suffix, versionSuffix: suffix } : {}),
  });

  const patchedValidation = validateModuleScript(patchedScript, params.robot);

  if (!patchedValidation.ok) {
    return buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: BRACKET_RECOVERY_STRATEGY_ID,
      patchSource: "physical_bracket_recovery",
      originalScript: params.script,
      patchedScript,
      patches,
      patchReason: PATCH_REJECTED_REASON,
      validationResult: patchedValidation,
      issues: patchedValidation.issues.map((issue) => ({
        code: issue.code,
        message: issue.message,
        ...(issue.path !== undefined ? { path: issue.path } : {}),
      })),
      ...(scaleFactor !== undefined ? { durationScaleFactor: scaleFactor } : {}),
    });
  }

  const lowerDuration = Math.round(meanMotorDurationMs(bracket.lowerRun.script));
  const upperDuration = Math.round(meanMotorDurationMs(bracket.upperRun.script));
  const rationale = `${BRACKET_RECOVERY_PATCH_REASON} (${lowerDuration} ms → ${upperDuration} ms bracket → ${targetDurationMs} ms).`;

  return buildModuleScriptPatchResult({
    status: "patched",
    strategyId: BRACKET_RECOVERY_STRATEGY_ID,
    patchSource: "physical_bracket_recovery",
    originalScript: params.script,
    patchedScript,
    patches,
    patchReason: rationale,
    validationResult: patchedValidation,
    ...(scaleFactor !== undefined ? { durationScaleFactor: scaleFactor } : {}),
  });
}
