import type { ReachPointMissionIntent } from "@modubot/domain";
import {
  buildReachPointMissionIntent,
  computeReachPointPlan,
  defaultStartPose,
  normalizeAngleRad,
} from "@modubot/domain";
import { compileMissionIntent, parseAndCompileMission } from "@modubot/compiler";
import { prettyPrintModuleScript } from "@modubot/dsl";
import type { RobotDefinition } from "@modubot/domain";
import type { ParseAndCompileResult } from "@modubot/compiler";

import type { AiTargetPoint } from "../contracts/aiApi.js";

export function formatPlannedMissionCopy(plan: ReturnType<typeof computeReachPointPlan>): string {
  const driveLabel = plan.driveDistanceMeters.toFixed(2);

  if (!plan.requiresTurn) {
    return `Planned mission: drive ${driveLabel} m`;
  }

  const turnDegrees = Math.abs((normalizeAngleRad(plan.turnAngleRad) * 180) / Math.PI).toFixed(1);
  return `Planned mission: turn ${turnDegrees}° → drive ${driveLabel} m`;
}

/** Build a reach-point mission intent from a 2D lab target (centered start pose). */
export function resolveReachPointMissionIntent(
  targetPoint: AiTargetPoint,
): ReachPointMissionIntent {
  return buildReachPointMissionIntent({
    target: targetPoint,
    startPose: defaultStartPose(),
  });
}

/** Product mission label — honest turn+drive copy for 2D targets, passthrough for text-only. */
export function resolveProductMissionText(params: {
  missionText: string;
  targetPoint?: AiTargetPoint;
}): string {
  if (params.targetPoint === undefined) {
    return params.missionText.trim();
  }

  const plan = computeReachPointPlan(resolveReachPointMissionIntent(params.targetPoint));
  return formatPlannedMissionCopy(plan);
}

export function compileProductMission(params: {
  missionText: string;
  targetPoint?: AiTargetPoint;
  robot: RobotDefinition;
}): ParseAndCompileResult & { missionPlan?: ReturnType<typeof computeReachPointPlan> } {
  if (params.targetPoint !== undefined) {
    const intent = resolveReachPointMissionIntent(params.targetPoint);
    const plan = computeReachPointPlan(intent);
    const sourceText = formatPlannedMissionCopy(plan);
    const compiled = compileMissionIntent(intent, params.robot);

    if (!compiled.ok) {
      return {
        status: "failed",
        sourceText,
        phase: compiled.issues.some((issue) => issue.code.includes("VALIDATION_FAILED"))
          ? "validate"
          : "compile",
        issues: compiled.issues,
        notes: compiled.notes,
        intent,
        ...(compiled.script !== undefined ? { script: compiled.script } : {}),
      };
    }

    return {
      status: "success",
      sourceText,
      intent,
      script: compiled.script,
      prettyScript: prettyPrintModuleScript(compiled.script),
      validationResult: compiled.validationResult,
      notes: compiled.notes,
      strategy: compiled.strategy,
      missionPlan: plan,
    };
  }

  return parseAndCompileMission(params.missionText, params.robot);
}
