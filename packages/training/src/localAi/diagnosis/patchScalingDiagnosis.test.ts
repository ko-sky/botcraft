import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { createDefaultTrainingConfig } from "../../schemas/config.js";
import { runTrainingLoop } from "../../loop/runTrainingLoop.js";
import { drive10mMissionIntent } from "@modubot/domain";
import type { LocalAiControllerClient } from "../client/types.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../constants.js";
import { createLocalAiControllerPatchStrategy } from "../strategy/localAiControllerPatchStrategy.js";
import { createMockLocalAiTrainResult } from "../client/testFixtures.js";
import {
  captureSuggestContextSnapshot,
  computeHeuristicDurationScale,
} from "./captureSuggestContextSnapshot.js";
import {
  buildDrive10mPatchStrategySession,
  buildDrive10mRun0Context,
  buildDrive10mRun1Context,
  buildDrive10mTrainingRun,
  EPIC091_HEURISTIC_SCALE_AFTER_RUN_1,
  EPIC091_OBSERVED_SCALE,
  EPIC091_RUN_0,
  EPIC091_RUN_1,
} from "./drive10mScalingFixtures.js";

describe("EPIC-09.1 Stream A — suggest context diagnosis", () => {
  it("buildLocalAiControllerContext carries latest run metrics, not stale run-0 baseline", () => {
    const run0 = buildDrive10mRun0Context();
    const run1 = buildDrive10mRun1Context();

    const snap0 = captureSuggestContextSnapshot(run0);
    const snap1 = captureSuggestContextSnapshot(run1);

    expect(snap0.latestRunActualDistanceMeters).toBeCloseTo(EPIC091_RUN_0.actualDistanceMeters, 3);
    expect(snap1.latestRunActualDistanceMeters).toBeCloseTo(EPIC091_RUN_1.actualDistanceMeters, 3);
    expect(snap0.currentCandidateDurationMs).toBe(EPIC091_RUN_0.durationMs);
    expect(snap1.currentCandidateDurationMs).toBe(EPIC091_RUN_1.durationMs);
    expect(snap1.latestRunId).toBe("run-1");
    expect(snap1.latestRunIndex).toBe(1);

    const heuristic0 = computeHeuristicDurationScale(run0);
    const heuristic1 = computeHeuristicDurationScale(run1);
    expect(heuristic0).not.toBeNull();
    expect(heuristic1).toBeCloseTo(EPIC091_HEURISTIC_SCALE_AFTER_RUN_1, 3);
    expect(heuristic0!).not.toBeCloseTo(heuristic1!, 2);
  });

  it("records per-suggest context snapshots through patch strategy", async () => {
    const snapshots: ReturnType<typeof captureSuggestContextSnapshot>[] = [];
    const scales: number[] = [];

    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async (context) => {
        snapshots.push(captureSuggestContextSnapshot(context));
        const scale =
          snapshots.length === 1 ? EPIC091_OBSERVED_SCALE : EPIC091_OBSERVED_SCALE + 0.001;
        scales.push(scale);

        const leftDuration = context.currentCandidate.script.commands[0]!.durationMs!;
        const nextDuration = Math.round(leftDuration * scale);

        return {
          proposal: {
            outcome: "proposal",
            policyHeadId: "motor_duration_v1",
            patchSource: "ai_controller",
            strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
            confidence: 0.7,
            rationale: "Diagnosis mock — repeats near-constant scale",
            changes: [
              {
                moduleId: "left_motor",
                commandIndex: 0,
                field: "durationMs",
                previousValue: leftDuration,
                nextValue: nextDuration,
                scaleFactor: scale,
              },
              {
                moduleId: "right_motor",
                commandIndex: 1,
                field: "durationMs",
                previousValue: leftDuration,
                nextValue: nextDuration,
                scaleFactor: scale,
              },
            ],
          },
        };
      },
      train: async () => createMockLocalAiTrainResult({ experienceCount: 1, updateApplied: true }),
      getMetadata: async () => ({
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 1,
        policyVersion: 1,
      }),
    };

    const strategy = createLocalAiControllerPatchStrategy({ client });
    const run0 = buildDrive10mTrainingRun({ runId: "run-0", runIndex: 0, ...EPIC091_RUN_0 });
    const script1 = {
      ...drive10mBaselineScript,
      commands: drive10mBaselineScript.commands.map((command) => ({
        ...command,
        durationMs: EPIC091_RUN_1.durationMs,
      })),
    };
    const run1 = buildDrive10mTrainingRun({
      runId: "run-1",
      runIndex: 1,
      ...EPIC091_RUN_1,
      script: script1,
    });

    await strategy.proposePatch({
      script: drive10mBaselineScript,
      metrics: run0.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
      session: buildDrive10mPatchStrategySession({ runs: [run0], latestRun: run0 }),
    });

    await strategy.proposePatch({
      script: script1,
      metrics: run1.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 2,
      session: buildDrive10mPatchStrategySession({ runs: [run0, run1], latestRun: run1 }),
    });

    expect(snapshots).toHaveLength(2);
    expect(snapshots[1]!.latestRunActualDistanceMeters).toBeCloseTo(
      EPIC091_RUN_1.actualDistanceMeters,
      3,
    );
    expect(Math.abs(scales[0]! - scales[1]!)).toBeLessThan(0.05);

    const heuristicAfterRun1 = computeHeuristicDurationScale(buildDrive10mRun1Context());
    expect(heuristicAfterRun1).toBeCloseTo(EPIC091_HEURISTIC_SCALE_AFTER_RUN_1, 3);
    expect(scales[1]).not.toBeCloseTo(heuristicAfterRun1!, 2);
  });

  it("heuristic default training anchor remains unchanged (EPIC-07)", async () => {
    let callIndex = 0;

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-heuristic-anchor",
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
          result: createSuccessfulRunResult({ actualDistanceMeters: 9.999, durationMs: 49_427 }),
          reason: "Success",
        };
      },
    });

    expect(result.session.runs).toHaveLength(2);
    expect(result.session.runs[1]?.metrics.actualDistanceMeters).toBeCloseTo(9.999, 2);
    expect(result.session.runs[1]?.script.commands[0]?.durationMs).toBe(49_427);
    expect(result.trainingStrategy.patchSource).toBe("heuristic_optimizer");
  });
});
