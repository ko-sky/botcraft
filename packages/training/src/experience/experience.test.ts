import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  createFailedUndershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import { drive10mMissionIntent } from "@modubot/domain";
import { buildModuleScriptPatchResult } from "../patching/buildPatchResult.js";
import { createDefaultTrainingConfig } from "../schemas/config.js";
import { buildTrainingRun } from "../scoring/buildTrainingRun.js";
import { runTrainingLoop } from "../loop/runTrainingLoop.js";
import { REWARD_INVALID_PATCH_PENALTY, REWARD_SUCCESS_BONUS } from "./constants.js";
import {
  buildInstructionExperiencesFromLoopResult,
  buildInstructionUpdateExperience,
} from "./buildInstructionUpdateExperience.js";
import { computeInstructionUpdateReward } from "./computeInstructionUpdateReward.js";
import { instructionPatchSchema } from "../schemas/instructionPatchView.js";

function buildRun(params: {
  runId: string;
  runIndex: number;
  actualDistanceMeters: number;
  durationMs?: number;
  batteryUsedWh?: number;
  scriptVersion?: string;
}) {
  const isSuccess = Math.abs(params.actualDistanceMeters - 10) <= DRIVE_10M_TOLERANCE_METERS;

  return buildTrainingRun({
    runId: params.runId,
    runIndex: params.runIndex,
    scriptVersion: params.scriptVersion ?? `v${params.runIndex}`,
    script: drive10mBaselineScript,
    result: isSuccess
      ? createSuccessfulRunResult({
          actualDistanceMeters: params.actualDistanceMeters,
          durationMs: params.durationMs,
          batteryUsedWh: params.batteryUsedWh,
        })
      : createFailedUndershootResult({
          actualDistanceMeters: params.actualDistanceMeters,
          durationMs: params.durationMs ?? 14_000,
          batteryUsedWh: params.batteryUsedWh ?? 1,
        }),
    targetDistanceMeters: 10,
    toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
  });
}

describe("computeInstructionUpdateReward", () => {
  it("assigns strong positive reward for reaching the tolerance band", () => {
    const previous = buildRun({ runId: "run-0", runIndex: 0, actualDistanceMeters: 2.832 });
    const success = buildRun({ runId: "run-1", runIndex: 1, actualDistanceMeters: 10 });

    const reward = computeInstructionUpdateReward({
      previousRun: previous,
      outcomeRun: success,
      patch: null,
      patchOutcome: "applied",
    });

    expect(reward.components.successBonus).toBe(REWARD_SUCCESS_BONUS);
    expect(reward.components.errorDelta).toBeGreaterThan(0);
    expect(reward.total).toBeGreaterThan(REWARD_SUCCESS_BONUS);
  });

  it("rewards absolute error reduction without success", () => {
    const previous = buildRun({ runId: "run-0", runIndex: 0, actualDistanceMeters: 2.832 });
    const improved = buildRun({ runId: "run-1", runIndex: 1, actualDistanceMeters: 9.5 });

    const reward = computeInstructionUpdateReward({
      previousRun: previous,
      outcomeRun: improved,
      patch: null,
      patchOutcome: "applied",
    });

    expect(reward.components.successBonus).toBe(0);
    expect(reward.components.errorDelta).toBeGreaterThan(0);
    expect(reward.total).toBeGreaterThan(0);
  });

  it("penalizes worsening absolute error", () => {
    const previous = buildRun({ runId: "run-0", runIndex: 0, actualDistanceMeters: 9.5 });
    const worse = buildRun({ runId: "run-1", runIndex: 1, actualDistanceMeters: 5 });

    const reward = computeInstructionUpdateReward({
      previousRun: previous,
      outcomeRun: worse,
      patch: null,
      patchOutcome: "applied",
    });

    expect(reward.components.errorDelta).toBeLessThan(0);
    expect(reward.total).toBeLessThan(0);
  });

  it("penalizes invalid or rejected patches", () => {
    const previous = buildRun({ runId: "run-0", runIndex: 0, actualDistanceMeters: 2.832 });

    const rejectedPatch = instructionPatchSchema.parse({
      source: "ai_controller",
      strategyId: "local_ai_controller_v1",
      status: "rejected",
      validationState: "rejected",
      rationale: "DSL validation failed",
      changes: [],
    });

    const reward = computeInstructionUpdateReward({
      previousRun: previous,
      outcomeRun: null,
      patch: rejectedPatch,
      patchOutcome: "rejected",
    });

    expect(reward.components.patchValidity).toBe(REWARD_INVALID_PATCH_PENALTY);
    expect(reward.components.errorDelta).toBe(0);
    expect(reward.total).toBeLessThanOrEqual(REWARD_INVALID_PATCH_PENALTY);
  });

  it("applies secondary duration and energy costs", () => {
    const previous = buildRun({
      runId: "run-0",
      runIndex: 0,
      actualDistanceMeters: 2.832,
      durationMs: 14_000,
      batteryUsedWh: 1,
    });
    const cheaper = buildRun({
      runId: "run-1",
      runIndex: 1,
      actualDistanceMeters: 9.5,
      durationMs: 14_000,
      batteryUsedWh: 0.9,
    });
    const costlier = buildRun({
      runId: "run-2",
      runIndex: 2,
      actualDistanceMeters: 9.5,
      durationMs: 20_000,
      batteryUsedWh: 1.5,
    });

    const cheapReward = computeInstructionUpdateReward({
      previousRun: previous,
      outcomeRun: cheaper,
      patch: null,
      patchOutcome: "applied",
    });
    const costlyReward = computeInstructionUpdateReward({
      previousRun: previous,
      outcomeRun: costlier,
      patch: null,
      patchOutcome: "applied",
    });

    expect(cheapReward.total).toBeGreaterThan(costlyReward.total);
    expect(cheapReward.components.durationCost).toBeGreaterThan(
      costlyReward.components.durationCost,
    );
    expect(cheapReward.components.energyCost).toBeGreaterThan(costlyReward.components.energyCost);
  });

  it("adds stability bonus for consecutive improvements", () => {
    const run0 = buildRun({ runId: "run-0", runIndex: 0, actualDistanceMeters: 2.832 });
    const run1 = buildRun({ runId: "run-1", runIndex: 1, actualDistanceMeters: 6 });
    const run2 = buildRun({ runId: "run-2", runIndex: 2, actualDistanceMeters: 9.5 });

    const withoutStability = computeInstructionUpdateReward({
      previousRun: run1,
      outcomeRun: run2,
      patch: null,
      patchOutcome: "applied",
    });

    const withStability = computeInstructionUpdateReward({
      previousRun: run1,
      outcomeRun: run2,
      patch: null,
      patchOutcome: "applied",
      priorTransitionErrorDeltaMeters:
        run0.metrics.absoluteDistanceErrorMeters - run1.metrics.absoluteDistanceErrorMeters,
    });

    expect(withStability.components.stabilityBonus).toBeGreaterThan(0);
    expect(withStability.total).toBeGreaterThan(withoutStability.total);
  });
});

describe("buildInstructionUpdateExperience", () => {
  it("links previous candidate, patch, outcome run, and next candidate", () => {
    const previous = buildRun({ runId: "run-0", runIndex: 0, actualDistanceMeters: 2.832 });
    const outcome = buildRun({ runId: "run-1", runIndex: 1, actualDistanceMeters: 9.999 });

    const patch = instructionPatchSchema.parse({
      source: "heuristic_optimizer",
      strategyId: "drive_distance_duration_v1",
      status: "patched",
      validationState: "validated",
      rationale: "Undershoot — scale duration",
      changes: [
        {
          moduleId: "left_motor",
          field: "durationMs",
          previousValue: 14_000,
          nextValue: 49_427,
        },
      ],
    });

    const experience = buildInstructionUpdateExperience({
      sessionId: "sess-exp",
      sequenceIndex: 0,
      patchSequence: 1,
      previousRun: previous,
      outcomeRun: outcome,
      appliedPatch: patch,
      patchOutcome: "applied",
    });

    expect(experience.previousCandidate.script).toEqual(previous.script);
    expect(experience.nextCandidate?.script).toEqual(outcome.script);
    expect(experience.appliedPatch?.rationale).toContain("Undershoot");
    expect(experience.outcomeLearningSummary?.missionStatus).toBe("success");
    expect(experience.absoluteErrorDeltaMeters).toBeGreaterThan(0);
    expect(experience.reward.total).toBeGreaterThan(REWARD_SUCCESS_BONUS);
  });
});

describe("buildInstructionExperiencesFromLoopResult", () => {
  it("builds experiences from a heuristic training session without changing the loop", async () => {
    let callIndex = 0;

    const loopResult = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-exp-loop",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "drive 10 meters",
        targetDistanceMeters: 10,
        toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        maxRuns: 2,
      }),
      runSimulation: () => {
        callIndex += 1;
        if (callIndex === 1) {
          return { result: createBaselineUndershootResult(), reason: "Undershoot" };
        }
        return {
          result: createSuccessfulRunResult({ actualDistanceMeters: 9.999 }),
          reason: "Success",
        };
      },
    });

    const view = buildInstructionExperiencesFromLoopResult(loopResult);

    expect(view.experienceCount).toBe(1);
    expect(view.appliedPatchCount).toBe(1);
    expect(view.experiences[0]?.patchOutcome).toBe("applied");
    expect(view.experiences[0]?.missionSucceeded).toBe(true);
    expect(view.totalReward).toBeGreaterThan(0);
    expect(loopResult.appliedInstructionPatches).toHaveLength(1);
  });

  it("records rejected patch penalty experience when provided", () => {
    const previous = buildRun({ runId: "run-0", runIndex: 0, actualDistanceMeters: 2.832 });

    const loopResult = {
      session: {
        sessionId: "sess-reject",
        config: createDefaultTrainingConfig({
          sessionId: "sess-reject",
          robotId: simpleCarV1RobotDefinition.robotId,
          sourceText: "drive 10 meters",
          targetDistanceMeters: 10,
          toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        }),
        status: "completed" as const,
        runs: [previous],
        bestRun: null,
        issues: [],
      },
      initialScript: drive10mBaselineScript,
      bestScript: null,
      finalStatus: "completed" as const,
      stopReason: "patch_rejected" as const,
      stopMessage: "Patch rejected",
      trainingStrategy: {
        strategyId: "drive_distance_duration_v1",
        patchSource: "heuristic_optimizer" as const,
        description: "test",
      },
      appliedInstructionPatches: [],
    };

    const rejectedPatch = buildModuleScriptPatchResult({
      status: "rejected",
      strategyId: "drive_distance_duration_v1",
      originalScript: drive10mBaselineScript,
      patchedScript: drive10mBaselineScript,
      patches: [],
      patchReason: "Invalid patch",
      validationResult: { ok: false, issues: [{ code: "TEST", message: "fail" }] },
    }).instructionPatch;

    const view = buildInstructionExperiencesFromLoopResult(loopResult, {
      rejectedPatch,
    });

    expect(view.rejectedPatchCount).toBe(1);
    expect(view.experiences[0]?.patchOutcome).toBe("rejected");
    expect(view.experiences[0]?.reward.components.patchValidity).toBe(REWARD_INVALID_PATCH_PENALTY);
    expect(view.experiences[0]?.outcomeRunId).toBeNull();
  });
});
