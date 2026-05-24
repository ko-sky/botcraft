import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  createFailedUndershootResult,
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
  buildDrive10mPatchStrategySession,
  buildDrive10mTrainingRun,
  EPIC091_HEURISTIC_SCALE_AFTER_RUN_1,
  EPIC091_OBSERVED_SCALE,
  EPIC091_RUN_0,
  EPIC091_RUN_1,
} from "../diagnosis/drive10mScalingFixtures.js";
import type { LocalAiSafetyGuardEvidence } from "../safety/physicalScaleGuard.js";
import { LOCAL_AI_PHYSICAL_GUARD_REJECTED_CODE } from "../safety/physicalScaleGuardConstants.js";

function createRepeatingScaleClient(): LocalAiControllerClient {
  let suggestCall = 0;

  return {
    isAvailable: async () => true,
    suggest: async (context) => {
      suggestCall += 1;
      const scale = suggestCall === 1 ? EPIC091_OBSERVED_SCALE : EPIC091_OBSERVED_SCALE + 0.001;
      const leftDuration = context.currentCandidate.script.commands[0]!.durationMs;
      const nextDuration = Math.round(leftDuration * scale);

      return {
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.7,
          rationale: "Repeated unsafe scale mock",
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
      trainingSteps: 0,
      policyVersion: 0,
    }),
  };
}

describe("EPIC-09.1 Stream B — local_ai physical scale guard", () => {
  it("rejects repeated unsafe scale when fallbackToHeuristic is false", async () => {
    const safetyGuardEvents: LocalAiSafetyGuardEvidence[] = [];
    const strategy = createLocalAiControllerPatchStrategy({
      client: createRepeatingScaleClient(),
      physicalGuard: { fallbackToHeuristic: false, safetyGuardEvents },
    });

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

    const result = await strategy.proposePatch({
      script: script1,
      metrics: run1.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 2,
      session: buildDrive10mPatchStrategySession({ runs: [run0, run1], latestRun: run1 }),
    });

    expect(result.status).toBe("rejected");
    expect(result.patchReason).toBe("local_ai_physical_guard_rejected");
    expect(
      result.issues.some((issue) => issue.code === LOCAL_AI_PHYSICAL_GUARD_REJECTED_CODE),
    ).toBe(true);
    expect(safetyGuardEvents).toHaveLength(1);
    expect(safetyGuardEvents[0]).toMatchObject({
      applied: true,
      reason: "unsafe_physical_scale",
      action: "rejected",
    });
    expect(safetyGuardEvents[0]!.aiScale).toBeCloseTo(EPIC091_OBSERVED_SCALE, 2);
    expect(safetyGuardEvents[0]!.expectedScale).toBeCloseTo(EPIC091_HEURISTIC_SCALE_AFTER_RUN_1, 2);
  });

  it("falls back to heuristic correction when fallbackToHeuristic is true", async () => {
    const safetyGuardEvents: LocalAiSafetyGuardEvidence[] = [];
    const strategy = createLocalAiControllerPatchStrategy({
      client: createRepeatingScaleClient(),
      physicalGuard: { fallbackToHeuristic: true, safetyGuardEvents },
    });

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

    const result = await strategy.proposePatch({
      script: script1,
      metrics: run1.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 2,
      session: buildDrive10mPatchStrategySession({ runs: [run0, run1], latestRun: run1 }),
    });

    expect(result.status).toBe("patched");
    expect(result.patchSource).toBe("heuristic_optimizer");
    expect(result.durationScaleFactor).toBeCloseTo(EPIC091_HEURISTIC_SCALE_AFTER_RUN_1, 2);
    expect(safetyGuardEvents[0]?.action).toBe("fallback_to_heuristic");
  });

  it("with fallback enabled, drive 10m loop reaches target after unsafe second AI scale", async () => {
    const safetyGuardEvents: LocalAiSafetyGuardEvidence[] = [];
    let simulationCall = 0;

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-guard-fallback",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "drive 10 meters",
        targetDistanceMeters: 10,
        toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        maxRuns: 3,
      }),
      patchStrategy: createLocalAiControllerPatchStrategy({
        client: createRepeatingScaleClient(),
        physicalGuard: { fallbackToHeuristic: true, safetyGuardEvents },
      }),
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

        return {
          result: createSuccessfulRunResult({ actualDistanceMeters: 9.999, durationMs: duration }),
          reason: "Success",
        };
      },
    });

    expect(result.stopReason).toBe("success");
    expect(result.session.bestRun?.missionStatus).toBe("success");
    expect(safetyGuardEvents).toHaveLength(1);
    expect(safetyGuardEvents[0]?.action).toBe("fallback_to_heuristic");
    expect(result.session.runs.at(-1)?.metrics.actualDistanceMeters).toBeCloseTo(9.999, 2);
  });

  it("unsafe AI patch does not become best known when guard rejects without fallback", async () => {
    let simulationCall = 0;

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-guard-reject",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "drive 10 meters",
        targetDistanceMeters: 10,
        toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        maxRuns: 5,
      }),
      patchStrategy: createLocalAiControllerPatchStrategy({
        client: createRepeatingScaleClient(),
        physicalGuard: { fallbackToHeuristic: false },
      }),
      runSimulation: () => {
        simulationCall += 1;
        if (simulationCall === 1) {
          return { result: createBaselineUndershootResult(), reason: "Undershoot" };
        }

        return {
          result: createFailedUndershootResult({
            actualDistanceMeters: EPIC091_RUN_1.actualDistanceMeters,
          }),
          reason: "Undershoot",
        };
      },
    });

    expect(result.stopReason).toBe("patch_rejected");
    expect(result.session.runs).toHaveLength(2);
    expect(result.session.runs[1]?.metrics.actualDistanceMeters).toBeCloseTo(
      EPIC091_RUN_1.actualDistanceMeters,
      3,
    );
    expect(result.session.runs).toHaveLength(2);
    expect(result.appliedInstructionPatches).toHaveLength(1);
  });
});
