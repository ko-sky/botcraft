import { toInstructionCandidate } from "../instruction/adapters.js";
import type { InstructionPatch } from "../schemas/instructionPatchView.js";
import type { TrainingLoopResult } from "../schemas/loop.js";
import type { TrainingRun } from "../schemas/run.js";
import { buildControllerLearningSummary } from "./buildLearningSummary.js";
import { computeInstructionUpdateReward } from "./computeInstructionUpdateReward.js";
import type {
  InstructionExperienceSessionView,
  InstructionPatchOutcome,
  InstructionUpdateExperience,
} from "./schemas.js";
import {
  instructionExperienceSessionViewSchema,
  instructionUpdateExperienceSchema,
} from "./schemas.js";

export type BuildInstructionUpdateExperienceParams = {
  sessionId: string;
  sequenceIndex: number;
  patchSequence: number;
  previousRun: TrainingRun;
  outcomeRun: TrainingRun | null;
  appliedPatch: InstructionPatch | null;
  patchOutcome: InstructionPatchOutcome;
  priorTransitionErrorDeltaMeters?: number | null;
};

export function buildInstructionUpdateExperience(
  params: BuildInstructionUpdateExperienceParams,
): InstructionUpdateExperience {
  const previousCandidate = toInstructionCandidate(params.previousRun.script, {
    versionLabel: params.previousRun.scriptVersion,
    validationState: "validated",
  });

  const nextCandidate =
    params.outcomeRun !== null
      ? toInstructionCandidate(params.outcomeRun.script, {
          versionLabel: params.outcomeRun.scriptVersion,
          validationState: "validated",
        })
      : null;

  const absoluteErrorDeltaMeters =
    params.outcomeRun !== null
      ? params.previousRun.metrics.absoluteDistanceErrorMeters -
        params.outcomeRun.metrics.absoluteDistanceErrorMeters
      : null;

  const reward = computeInstructionUpdateReward({
    previousRun: params.previousRun,
    outcomeRun: params.outcomeRun,
    patch: params.appliedPatch,
    patchOutcome: params.patchOutcome,
    ...(params.priorTransitionErrorDeltaMeters !== undefined
      ? { priorTransitionErrorDeltaMeters: params.priorTransitionErrorDeltaMeters }
      : {}),
  });

  return instructionUpdateExperienceSchema.parse({
    experienceId: `${params.sessionId}-exp-${params.sequenceIndex}`,
    sessionId: params.sessionId,
    sequenceIndex: params.sequenceIndex,
    patchSequence: params.patchSequence,
    previousCandidate,
    appliedPatch: params.appliedPatch,
    patchOutcome: params.patchOutcome,
    previousRunId: params.previousRun.runId,
    outcomeRunId: params.outcomeRun?.runId ?? null,
    previousLearningSummary: buildControllerLearningSummary(params.previousRun),
    outcomeLearningSummary:
      params.outcomeRun !== null ? buildControllerLearningSummary(params.outcomeRun) : null,
    nextCandidate,
    missionSucceeded: params.outcomeRun?.missionStatus === "success",
    absoluteErrorDeltaMeters,
    reward,
  });
}

export type BuildSessionInstructionExperiencesParams = {
  loopResult: TrainingLoopResult;
  /** When the loop stopped on patch_rejected, pass the failed patch for a penalty experience. */
  rejectedPatch?: InstructionPatch | null;
};

/**
 * Build AI-ready experiences from an completed training session.
 * Each applied patch links run N → patch → run N+1 with computed reward.
 */
export function buildSessionInstructionExperiences(
  params: BuildSessionInstructionExperiencesParams,
): InstructionExperienceSessionView {
  const { loopResult, rejectedPatch = null } = params;
  const { session, appliedInstructionPatches } = loopResult;
  const runs = session.runs;
  const experiences: InstructionUpdateExperience[] = [];

  let priorTransitionErrorDelta: number | null = null;

  for (let patchIndex = 0; patchIndex < appliedInstructionPatches.length; patchIndex += 1) {
    const previousRun = runs[patchIndex];
    const outcomeRun = runs[patchIndex + 1];
    const appliedPatch = appliedInstructionPatches[patchIndex];

    if (previousRun === undefined || outcomeRun === undefined || appliedPatch === undefined) {
      continue;
    }

    const experience = buildInstructionUpdateExperience({
      sessionId: session.sessionId,
      sequenceIndex: experiences.length,
      patchSequence: patchIndex + 1,
      previousRun,
      outcomeRun,
      appliedPatch,
      patchOutcome: "applied",
      priorTransitionErrorDeltaMeters: priorTransitionErrorDelta,
    });

    experiences.push(experience);
    priorTransitionErrorDelta = experience.absoluteErrorDeltaMeters;
  }

  if (rejectedPatch !== null && runs.length > 0) {
    const lastRun = runs[runs.length - 1]!;

    experiences.push(
      buildInstructionUpdateExperience({
        sessionId: session.sessionId,
        sequenceIndex: experiences.length,
        patchSequence: appliedInstructionPatches.length + 1,
        previousRun: lastRun,
        outcomeRun: null,
        appliedPatch: rejectedPatch,
        patchOutcome: "rejected",
        priorTransitionErrorDeltaMeters: priorTransitionErrorDelta,
      }),
    );
  }

  const totalReward = experiences.reduce((sum, entry) => sum + entry.reward.total, 0);
  const rejectedPatchCount = experiences.filter(
    (entry) => entry.patchOutcome === "rejected",
  ).length;

  return instructionExperienceSessionViewSchema.parse({
    sessionId: session.sessionId,
    experiences,
    totalReward,
    experienceCount: experiences.length,
    appliedPatchCount: appliedInstructionPatches.length,
    rejectedPatchCount,
  });
}

/** Convenience wrapper over {@link TrainingLoopResult}. */
export function buildInstructionExperiencesFromLoopResult(
  loopResult: TrainingLoopResult,
  options: { rejectedPatch?: InstructionPatch | null } = {},
): InstructionExperienceSessionView {
  return buildSessionInstructionExperiences({
    loopResult,
    rejectedPatch: options.rejectedPatch ?? null,
  });
}
