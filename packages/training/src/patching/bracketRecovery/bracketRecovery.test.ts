import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  createFailedOvershootResult,
  createFailedUndershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { buildTrainingRun } from "../../scoring/buildTrainingRun.js";
import {
  EPIC091_RUN_0,
  EPIC091_RUN_1,
  EPIC091_RUN_2,
} from "../../localAi/diagnosis/drive10mScalingFixtures.js";
import { createDefaultTrainingConfig } from "../../schemas/config.js";
import { runTrainingLoop } from "../../loop/runTrainingLoop.js";
import { drive10mMissionIntent } from "@modubot/domain";
import { createLocalAiControllerPatchStrategy } from "../../localAi/strategy/localAiControllerPatchStrategy.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../../localAi/constants.js";
import type { LocalAiControllerClient } from "../../localAi/client/types.js";
import { createMockLocalAiTrainResult } from "../../localAi/client/testFixtures.js";
import { driveDistanceDurationPatchStrategy } from "../../patching/strategy/driveDistanceDurationPatchStrategy.js";
import {
  findDurationBracket,
  interpolateDurationForTarget,
  proposeBracketRecoveryPatch,
} from "./index.js";

function cloneScriptWithDuration(durationMs: number) {
  return {
    ...drive10mBaselineScript,
    commands: drive10mBaselineScript.commands.map((command) => ({
      ...command,
      durationMs,
    })),
  };
}

function buildRun(params: {
  runId: string;
  runIndex: number;
  actualDistanceMeters: number;
  durationMs: number;
}) {
  const script = cloneScriptWithDuration(params.durationMs);
  const isOvershoot = params.actualDistanceMeters > 10;

  return buildTrainingRun({
    runId: params.runId,
    runIndex: params.runIndex,
    scriptVersion: script.version,
    script,
    result: isOvershoot
      ? createFailedOvershootResult({
          actualDistanceMeters: params.actualDistanceMeters,
          durationMs: params.durationMs,
        })
      : createFailedUndershootResult({
          actualDistanceMeters: params.actualDistanceMeters,
          durationMs: params.durationMs,
        }),
    targetDistanceMeters: 10,
    toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    reason: isOvershoot ? "Overshoot" : "Undershoot",
  });
}

describe("EPIC-09.1 Stream C — bracket recovery", () => {
  it("findDurationBracket selects undershoot/overshoot pair with shared motor pattern", () => {
    const run0 = buildRun({ runId: "run-0", runIndex: 0, ...EPIC091_RUN_0 });
    const run1 = buildRun({ runId: "run-1", runIndex: 1, ...EPIC091_RUN_1 });
    const run2 = buildRun({ runId: "run-2", runIndex: 2, ...EPIC091_RUN_2 });

    const bracket = findDurationBracket({ runs: [run0, run1, run2], targetDistanceMeters: 10 });

    expect(bracket).not.toBeNull();
    expect(bracket!.lowerRun.runId).toBe("run-1");
    expect(bracket!.upperRun.runId).toBe("run-2");
  });

  it("interpolateDurationForTarget yields ~49430 ms for observed EPIC-09.1 bracket", () => {
    const run1 = buildRun({ runId: "run-1", runIndex: 1, ...EPIC091_RUN_1 });
    const run2 = buildRun({ runId: "run-2", runIndex: 2, ...EPIC091_RUN_2 });

    const duration = interpolateDurationForTarget({
      bracket: { lowerRun: run1, upperRun: run2 },
      targetDistanceMeters: 10,
    });

    expect(duration).toBeGreaterThanOrEqual(49_400);
    expect(duration).toBeLessThanOrEqual(49_460);
  });

  it("proposeBracketRecoveryPatch labels source as physical_bracket_recovery", () => {
    const run1 = buildRun({ runId: "run-1", runIndex: 1, ...EPIC091_RUN_1 });
    const run2 = buildRun({ runId: "run-2", runIndex: 2, ...EPIC091_RUN_2 });
    const script = cloneScriptWithDuration(EPIC091_RUN_2.durationMs);

    const patch = proposeBracketRecoveryPatch({
      script,
      robot: simpleCarV1RobotDefinition,
      runs: [run1, run2],
      targetDistanceMeters: 10,
      patchSequence: 3,
      bracket: { lowerRun: run1, upperRun: run2 },
    });

    expect(patch?.status).toBe("patched");
    expect(patch?.patchSource).toBe("physical_bracket_recovery");
    expect(patch?.patchReason).toContain("Interpolated duration from undershoot/overshoot bracket");
    expect(patch?.patchedScript.commands[0]?.durationMs).toBeGreaterThanOrEqual(49_400);
  });

  it("returns null when no bracket exists", () => {
    const run0 = buildRun({ runId: "run-0", runIndex: 0, ...EPIC091_RUN_0 });

    expect(
      proposeBracketRecoveryPatch({
        script: drive10mBaselineScript,
        robot: simpleCarV1RobotDefinition,
        runs: [run0],
        targetDistanceMeters: 10,
      }),
    ).toBeNull();
  });

  it("does not affect normal heuristic 2-run success", async () => {
    let callIndex = 0;

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-heuristic-bracket",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "drive 10 meters",
        targetDistanceMeters: 10,
        toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        maxRuns: 2,
      }),
      patchStrategy: driveDistanceDurationPatchStrategy,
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

    expect(result.stopReason).toBe("success");
    expect(
      result.appliedInstructionPatches.every((p) => p.source !== "physical_bracket_recovery"),
    ).toBe(true);
  });

  it("recovers local_ai overshoot session to target via bracket interpolation", async () => {
    let suggestCall = 0;
    let simulationCall = 0;

    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async (context) => {
        suggestCall += 1;
        const duration = context.currentCandidate.script.commands[0]!.durationMs;
        const scale = suggestCall === 1 ? 37_466 / 14_000 : 2.677;
        const nextDuration = Math.round(duration * scale);

        return {
          proposal: {
            outcome: "proposal",
            policyHeadId: "motor_duration_v1",
            patchSource: "ai_controller",
            strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
            confidence: 0.7,
            rationale: "Bad repeating scale",
            changes: [
              {
                moduleId: "left_motor",
                commandIndex: 0,
                field: "durationMs",
                previousValue: duration,
                nextValue: nextDuration,
                scaleFactor: nextDuration / duration,
              },
              {
                moduleId: "right_motor",
                commandIndex: 1,
                field: "durationMs",
                previousValue: duration,
                nextValue: nextDuration,
                scaleFactor: nextDuration / duration,
              },
            ],
          },
        };
      },
      train: async () => createMockLocalAiTrainResult({ experienceCount: 2, updateApplied: true }),
      getMetadata: async () => ({
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 1,
        policyVersion: 1,
      }),
    };

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-bracket-recovery",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "drive 10 meters",
        targetDistanceMeters: 10,
        toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        maxRuns: 4,
      }),
      patchStrategy: createLocalAiControllerPatchStrategy({ client }),
      runSimulation: (script) => {
        simulationCall += 1;
        const duration = script.commands[0]?.durationMs ?? EPIC091_RUN_0.durationMs;

        if (simulationCall === 1) {
          return { result: createBaselineUndershootResult(), reason: "Undershoot" };
        }

        if (simulationCall === 2) {
          return {
            result: createFailedUndershootResult({
              actualDistanceMeters: EPIC091_RUN_1.actualDistanceMeters,
              durationMs: duration,
            }),
            reason: "Undershoot",
          };
        }

        if (simulationCall === 3) {
          return {
            result: createFailedOvershootResult({
              actualDistanceMeters: EPIC091_RUN_2.actualDistanceMeters,
              durationMs: duration,
            }),
            reason: "Overshoot",
          };
        }

        return {
          result: createSuccessfulRunResult({
            actualDistanceMeters: 9.999,
            durationMs: duration,
          }),
          reason: "Success",
        };
      },
    });

    expect(result.stopReason).toBe("success");
    expect(result.session.bestRun?.missionStatus).toBe("success");
    expect(result.session.runs.at(-1)?.metrics.actualDistanceMeters).toBeCloseTo(9.999, 2);
    expect(
      result.appliedInstructionPatches.some(
        (patch) => patch.source === "physical_bracket_recovery",
      ),
    ).toBe(true);
    expect(suggestCall).toBe(2);
  });
});
