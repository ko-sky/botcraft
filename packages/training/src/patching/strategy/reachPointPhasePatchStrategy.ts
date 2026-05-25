import {
  computeReachPointAttemptMetrics,
  computeReachPointPlan,
  isReachPointMissionIntent,
  type MissionIntent,
  type ReachPointAttemptMetrics,
  type ValidationIssue,
} from "@modubot/domain";
import {
  parseDifferentialDrivePhases,
  validateModuleScript,
  type ModuleScript,
} from "@modubot/dsl";

import { buildModuleScriptPatchResult } from "../buildPatchResult.js";
import {
  PATCH_MAX_DURATION_SCALE,
  PATCH_MIN_DURATION_SCALE,
  PATCH_UNDERSHOOT_FALLBACK_INCREASE_PERCENT,
} from "../constants.js";
import type { TrainingIssue } from "../../schemas/issues.js";
import type { TrainingRun } from "../../schemas/run.js";
import type { ModuleScriptPatchResult } from "../../schemas/patch.js";
import type { InstructionPatchPhaseEvidence } from "../../schemas/instructionPatchView.js";
import type { InstructionPatchStrategyContext } from "./types.js";
import { applyPhaseDurationPatchToScript } from "../applyPhaseDurationPatch.js";
import {
  REACH_POINT_HEADING_ERROR_THRESHOLD_RAD,
  REACH_POINT_PHASE_PATCH_STRATEGY_ID,
  PATCH_MIN_ALONG_TRACK_METERS,
} from "../reachPointPatchConstants.js";

const PATCH_REJECTED_REASON = "Patch rejected: resulting script failed DSL validation.";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mapValidationIssues(issues: ValidationIssue[]): TrainingIssue[] {
  return issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    ...(issue.path !== undefined ? { path: issue.path } : {}),
  }));
}

function headingErrorDeg(attempt: ReachPointAttemptMetrics): number {
  return (Math.abs(attempt.headingErrorRad) * 180) / Math.PI;
}

function isHeadingAcceptable(attempt: ReachPointAttemptMetrics): boolean {
  return Math.abs(attempt.headingErrorRad) <= REACH_POINT_HEADING_ERROR_THRESHOLD_RAD;
}

function toPhaseEvidence(params: {
  targetPhaseKind: "turn_in_place" | "straight_drive";
  scaleFactor: number;
  attempt: ReachPointAttemptMetrics;
}): InstructionPatchPhaseEvidence {
  const headingAccepted = isHeadingAcceptable(params.attempt);
  const patchedPhase =
    params.targetPhaseKind === "turn_in_place" ? "differential_turn" : "drive_forward";

  return {
    patchedPhase,
    ...(params.targetPhaseKind === "straight_drive" && headingAccepted
      ? { frozenPhase: "differential_turn" as const }
      : {}),
    headingGate: headingAccepted ? ("accepted" as const) : ("rejected" as const),
    headingErrorDeg: headingErrorDeg(params.attempt),
    scaleFactor: params.scaleFactor,
  };
}

function phaseDurations(
  script: Pick<ModuleScript, "commands">,
): { turnDurationMs: number; driveDurationMs: number } | null {
  const phases = parseDifferentialDrivePhases(script.commands);

  if (phases === null) {
    return null;
  }

  return {
    turnDurationMs: phases
      .filter((phase) => phase.kind === "turn_in_place")
      .reduce((sum, phase) => sum + phase.durationMs, 0),
    driveDurationMs: phases
      .filter((phase) => phase.kind === "straight_drive")
      .reduce((sum, phase) => sum + phase.durationMs, 0),
  };
}

function resolveReachPointAttemptMetrics(
  intent: MissionIntent,
  context: InstructionPatchStrategyContext,
): ReachPointAttemptMetrics | null {
  if (!isReachPointMissionIntent(intent)) {
    return null;
  }

  const latestRun = context.session?.latestRun;

  if (latestRun === undefined) {
    return null;
  }

  const finalPose = latestRun.metrics.finalPosition;

  if (finalPose === undefined) {
    return null;
  }

  return computeReachPointAttemptMetrics(intent, {
    actualDistanceMeters: context.metrics.actualDistanceMeters,
    finalPose: {
      x: finalPose.x,
      y: finalPose.y,
      headingRad: latestRun.metrics.reachPoint?.actualFinalHeadingRad ?? 0,
    },
    distanceToTargetMeters: context.metrics.distanceToTargetMeters,
  });
}

type ReachPointDriveBracket = {
  lowerRun: TrainingRun;
  upperRun: TrainingRun;
  targetDriveDurationMs: number;
};

function classifyDriveProgress(
  attempt: ReachPointAttemptMetrics,
): "undershoot" | "overshoot" | "on_target" {
  if (attempt.targetReached) {
    return "on_target";
  }

  if (
    attempt.alongTrackProgressMeters <
    attempt.plannedDriveDistanceMeters - attempt.successRadiusMeters
  ) {
    return "undershoot";
  }

  if (
    attempt.alongTrackProgressMeters >
    attempt.plannedDriveDistanceMeters + attempt.successRadiusMeters
  ) {
    return "overshoot";
  }

  return "on_target";
}

function findPhaseLocalDriveBracket(
  runs: readonly TrainingRun[],
  currentScript: ModuleScript,
): ReachPointDriveBracket | null {
  const currentDurations = phaseDurations(currentScript);

  if (currentDurations === null) {
    return null;
  }

  const candidates = runs
    .map((run) => {
      const attempt = run.metrics.reachPoint;
      const durations = phaseDurations(run.script);

      if (attempt === undefined || durations === null || !isHeadingAcceptable(attempt)) {
        return null;
      }

      if (Math.abs(durations.turnDurationMs - currentDurations.turnDurationMs) > 1) {
        return null;
      }

      return {
        run,
        attempt,
        durations,
        progressKind: classifyDriveProgress(attempt),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const undershoots = candidates.filter((entry) => entry.progressKind === "undershoot");
  const overshoots = candidates.filter((entry) => entry.progressKind === "overshoot");

  if (undershoots.length === 0 || overshoots.length === 0) {
    return null;
  }

  let best: ReachPointDriveBracket | null = null;
  let bestSpan = Number.POSITIVE_INFINITY;

  for (const lower of undershoots) {
    for (const upper of overshoots) {
      const lowerProgress = lower.attempt.alongTrackProgressMeters;
      const upperProgress = upper.attempt.alongTrackProgressMeters;

      if (upperProgress <= lowerProgress) {
        continue;
      }

      const span = upperProgress - lowerProgress;
      const targetProgress = lower.attempt.plannedDriveDistanceMeters;
      const fraction = (targetProgress - lowerProgress) / span;
      const targetDriveDurationMs =
        lower.durations.driveDurationMs +
        fraction * (upper.durations.driveDurationMs - lower.durations.driveDurationMs);

      if (Number.isFinite(targetDriveDurationMs) && span < bestSpan) {
        bestSpan = span;
        best = {
          lowerRun: lower.run,
          upperRun: upper.run,
          targetDriveDurationMs,
        };
      }
    }
  }

  return best;
}

export function computeReachPointPhasePatchScale(params: {
  attempt: ReachPointAttemptMetrics;
  plan: ReturnType<typeof computeReachPointPlan>;
}): { targetPhaseKind: "turn_in_place" | "straight_drive"; scaleFactor: number } | null {
  if (params.attempt.targetReached) {
    return null;
  }

  const headingAcceptable = isHeadingAcceptable(params.attempt);

  if (!headingAcceptable && params.plan.requiresTurn) {
    const turnScale = clamp(
      1 +
        Math.abs(params.attempt.headingErrorRad) /
          Math.max(Math.abs(params.plan.turnAngleRad), 0.01),
      1,
      PATCH_MAX_DURATION_SCALE,
    );

    return { targetPhaseKind: "turn_in_place", scaleFactor: turnScale };
  }

  const alongTrack = Math.max(
    params.attempt.alongTrackProgressMeters,
    PATCH_MIN_ALONG_TRACK_METERS,
  );
  const rawDriveScale = params.attempt.plannedDriveDistanceMeters / alongTrack;

  if (params.attempt.alongTrackProgressMeters <= 0) {
    return {
      targetPhaseKind: "straight_drive",
      scaleFactor: clamp(
        1 + PATCH_UNDERSHOOT_FALLBACK_INCREASE_PERCENT / 100,
        1,
        PATCH_MAX_DURATION_SCALE,
      ),
    };
  }

  if (rawDriveScale > 1) {
    return {
      targetPhaseKind: "straight_drive",
      scaleFactor: clamp(rawDriveScale, 1, PATCH_MAX_DURATION_SCALE),
    };
  }

  if (rawDriveScale < 1) {
    return {
      targetPhaseKind: "straight_drive",
      scaleFactor: clamp(rawDriveScale, PATCH_MIN_DURATION_SCALE, 1),
    };
  }

  return null;
}

export function formatReachPointPhasePatchReason(params: {
  targetPhaseKind: "turn_in_place" | "straight_drive";
  scaleFactor: number;
  attempt: ReachPointAttemptMetrics;
  previousDurationMs?: number;
  nextDurationMs?: number;
  recoveryKind?: "proportional" | "bracket";
}): string {
  const scaleLabel = `${params.scaleFactor.toFixed(2)}×`;
  const phaseLabel =
    params.targetPhaseKind === "turn_in_place" ? "differential turn" : "drive forward";

  if (params.scaleFactor === 1) {
    return "Target-point mission inside tolerance — no phase patch required.";
  }

  if (params.targetPhaseKind === "turn_in_place") {
    return `Heading gate rejected (${headingErrorDeg(params.attempt).toFixed(1)}°). Patched ${phaseLabel} phase ${scaleLabel}; drive phase frozen.`;
  }

  const durationCopy =
    params.previousDurationMs !== undefined && params.nextDurationMs !== undefined
      ? ` from ${Math.round(params.previousDurationMs)} ms to ${Math.round(params.nextDurationMs)} ms`
      : "";
  const recoveryCopy = params.recoveryKind === "bracket" ? "Bracket recovery" : "Phase recovery";

  return `Heading acceptable (${headingErrorDeg(params.attempt).toFixed(1)}°). Turn phase locked. ${recoveryCopy}: ${phaseLabel} phase scaled ${scaleLabel}${durationCopy} (${params.attempt.alongTrackProgressMeters.toFixed(2)} m / ${params.attempt.plannedDriveDistanceMeters.toFixed(2)} m planned).`;
}

/** Phase-aware duration patch for reach_point_2d missions (EPIC-10.1). */
export function proposeReachPointPhasePatch(
  context: InstructionPatchStrategyContext,
  options?: { patchSource?: "heuristic_optimizer" | "phase_recovery" },
): ModuleScriptPatchResult {
  const intent = context.session?.intent;

  if (intent === undefined || !isReachPointMissionIntent(intent)) {
    return buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
      patchSource: options?.patchSource ?? "heuristic_optimizer",
      originalScript: context.script,
      patchedScript: context.script,
      patches: [],
      patchReason: "Reach-point phase patch requires a reach_point_2d session intent.",
      validationResult: {
        ok: false,
        issues: [
          { code: "REACH_POINT_INTENT_REQUIRED", message: "Missing reach_point_2d intent." },
        ],
      },
    });
  }

  const originalValidation = validateModuleScript(context.script, context.robot);

  if (!originalValidation.ok) {
    return buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
      patchSource: options?.patchSource ?? "heuristic_optimizer",
      originalScript: context.script,
      patchedScript: context.script,
      patches: [],
      patchReason: PATCH_REJECTED_REASON,
      validationResult: originalValidation,
      issues: mapValidationIssues(originalValidation.issues),
    });
  }

  const attempt =
    context.metrics.reachPoint ??
    resolveReachPointAttemptMetrics(intent, context) ??
    computeReachPointAttemptMetrics(intent, {
      actualDistanceMeters: context.metrics.actualDistanceMeters,
      finalPose: {
        x: context.metrics.finalPosition?.x ?? 0,
        y: context.metrics.finalPosition?.y ?? 0,
        headingRad: 0,
      },
      distanceToTargetMeters: context.metrics.distanceToTargetMeters,
    });

  const plan = computeReachPointPlan(intent);
  const currentDurations = phaseDurations(context.script);
  const driveBracket =
    isHeadingAcceptable(attempt) && context.session !== undefined
      ? findPhaseLocalDriveBracket(context.session.runs, context.script)
      : null;

  if (driveBracket !== null && currentDurations !== null && currentDurations.driveDurationMs > 0) {
    const scaleFactor = clamp(
      driveBracket.targetDriveDurationMs / currentDurations.driveDurationMs,
      PATCH_MIN_DURATION_SCALE,
      PATCH_MAX_DURATION_SCALE,
    );
    const suffix = context.patchSequence !== undefined ? `_br${context.patchSequence}` : undefined;
    const { patchedScript, patches } = applyPhaseDurationPatchToScript({
      script: context.script,
      targetPhaseKind: "straight_drive",
      scaleFactor,
      ...(suffix !== undefined ? { scriptIdSuffix: suffix, versionSuffix: suffix } : {}),
    });
    const patchedValidation = validateModuleScript(patchedScript, context.robot);
    const nextDurations = phaseDurations(patchedScript);
    const phaseEvidence = toPhaseEvidence({
      targetPhaseKind: "straight_drive",
      scaleFactor,
      attempt,
    });

    if (!patchedValidation.ok) {
      return buildModuleScriptPatchResult({
        status: "rejected",
        strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
        patchSource: options?.patchSource ?? "heuristic_optimizer",
        originalScript: context.script,
        patchedScript,
        patches,
        patchReason: PATCH_REJECTED_REASON,
        validationResult: patchedValidation,
        issues: mapValidationIssues(patchedValidation.issues),
        durationScaleFactor: scaleFactor,
        phaseEvidence,
      });
    }

    return buildModuleScriptPatchResult({
      status: "patched",
      strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
      patchSource: "physical_bracket_recovery",
      originalScript: context.script,
      patchedScript,
      patches,
      patchReason: formatReachPointPhasePatchReason({
        targetPhaseKind: "straight_drive",
        scaleFactor,
        attempt,
        previousDurationMs: currentDurations.driveDurationMs,
        ...(nextDurations !== null ? { nextDurationMs: nextDurations.driveDurationMs } : {}),
        recoveryKind: "bracket",
      }),
      validationResult: patchedValidation,
      durationScaleFactor: scaleFactor,
      phaseEvidence,
    });
  }

  const phasePatch = computeReachPointPhasePatchScale({ attempt, plan });

  if (phasePatch === null) {
    return buildModuleScriptPatchResult({
      status: "no_patch",
      strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
      patchSource: options?.patchSource ?? "heuristic_optimizer",
      originalScript: context.script,
      patchedScript: context.script,
      patches: [],
      patchReason: formatReachPointPhasePatchReason({
        targetPhaseKind: "straight_drive",
        scaleFactor: 1,
        attempt,
      }),
      validationResult: { ok: true },
    });
  }

  const suffix = context.patchSequence !== undefined ? `_p${context.patchSequence}` : undefined;
  const { patchedScript, patches } = applyPhaseDurationPatchToScript({
    script: context.script,
    targetPhaseKind: phasePatch.targetPhaseKind,
    scaleFactor: phasePatch.scaleFactor,
    ...(suffix !== undefined ? { scriptIdSuffix: suffix, versionSuffix: suffix } : {}),
  });

  const patchedValidation = validateModuleScript(patchedScript, context.robot);
  const nextDurations = phaseDurations(patchedScript);
  const phaseEvidence = toPhaseEvidence({
    targetPhaseKind: phasePatch.targetPhaseKind,
    scaleFactor: phasePatch.scaleFactor,
    attempt,
  });

  if (!patchedValidation.ok) {
    return buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
      patchSource: options?.patchSource ?? "heuristic_optimizer",
      originalScript: context.script,
      patchedScript,
      patches,
      patchReason: PATCH_REJECTED_REASON,
      validationResult: patchedValidation,
      issues: mapValidationIssues(patchedValidation.issues),
      durationScaleFactor: phasePatch.scaleFactor,
      phaseEvidence,
    });
  }

  return buildModuleScriptPatchResult({
    status: "patched",
    strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
    patchSource: options?.patchSource ?? "heuristic_optimizer",
    originalScript: context.script,
    patchedScript,
    patches,
    patchReason: formatReachPointPhasePatchReason({
      targetPhaseKind: phasePatch.targetPhaseKind,
      scaleFactor: phasePatch.scaleFactor,
      attempt,
      ...(currentDurations !== null
        ? {
            previousDurationMs:
              phasePatch.targetPhaseKind === "straight_drive"
                ? currentDurations.driveDurationMs
                : currentDurations.turnDurationMs,
          }
        : {}),
      ...(nextDurations !== null
        ? {
            nextDurationMs:
              phasePatch.targetPhaseKind === "straight_drive"
                ? nextDurations.driveDurationMs
                : nextDurations.turnDurationMs,
          }
        : {}),
      recoveryKind: "proportional",
    }),
    validationResult: patchedValidation,
    durationScaleFactor: phasePatch.scaleFactor,
    phaseEvidence,
  });
}

export const reachPointPhasePatchStrategy = {
  strategyId: REACH_POINT_PHASE_PATCH_STRATEGY_ID,
  patchSource: "heuristic_optimizer" as const,
  description: "Reach-point phase-aware motor duration patch (EPIC-10.1)",
  proposePatch: proposeReachPointPhasePatch,
};
