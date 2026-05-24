import { describe, expect, it, vi } from "vitest";

import {
  createBaselineUndershootResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { drive10mMissionIntent } from "@modubot/domain";
import { buildTrainingRun } from "../../scoring/buildTrainingRun.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../constants.js";
import type { LocalAiControllerClient } from "../client/types.js";
import { createLocalAiControllerPatchStrategy } from "./localAiControllerPatchStrategy.js";

describe("createLocalAiControllerPatchStrategy", () => {
  it("rejects invalid controller proposals safely", async () => {
    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async () => ({
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.5,
          rationale: "Bad proposal",
          changes: [
            {
              moduleId: "left_motor",
              field: "durationMs",
              previousValue: 999,
              nextValue: 50_000,
            },
          ],
        },
      }),
      train: async () => ({
        status: "accepted_stub",
        message: "ok",
        policyHeadId: "motor_duration_v1",
        weightsUpdated: false,
        experienceCount: 1,
        policyVersion: 0,
        trainingSteps: 0,
      }),
      getMetadata: async () => ({
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 0,
        policyVersion: 0,
      }),
    };

    const strategy = createLocalAiControllerPatchStrategy({ client });
    const run = buildTrainingRun({
      runId: "run-0",
      runIndex: 0,
      scriptVersion: drive10mBaselineScript.version,
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
      reason: "Undershoot",
    });

    const result = await strategy.proposePatch({
      script: drive10mBaselineScript,
      metrics: run.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
      session: {
        sessionId: "sess-local-ai",
        sourceText: "drive 10 meters",
        intent: drive10mMissionIntent,
        initialScript: drive10mBaselineScript,
        latestRun: run,
        runs: [run],
        appliedInstructionPatches: [],
        maxRuns: 5,
      },
    });

    expect(result.status).toBe("rejected");
    expect(result.issues.some((issue) => issue.code === "previous_value_mismatch")).toBe(true);
  });

  it("applies validated controller proposals", async () => {
    const leftDuration = drive10mBaselineScript.commands[0]!.durationMs;
    const rightDuration = drive10mBaselineScript.commands[1]!.durationMs;

    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async () => ({
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.75,
          rationale: "Scale duration after undershoot",
          changes: [
            {
              moduleId: "left_motor",
              commandIndex: 0,
              field: "durationMs",
              previousValue: leftDuration,
              nextValue: 49_427,
              scaleFactor: 3.531,
            },
            {
              moduleId: "right_motor",
              commandIndex: 1,
              field: "durationMs",
              previousValue: rightDuration,
              nextValue: 49_427,
              scaleFactor: 3.531,
            },
          ],
        },
      }),
      train: vi.fn(),
      getMetadata: async () => ({
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 0,
        policyVersion: 0,
      }),
    };

    const strategy = createLocalAiControllerPatchStrategy({ client });
    const run = buildTrainingRun({
      runId: "run-0",
      runIndex: 0,
      scriptVersion: drive10mBaselineScript.version,
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
      reason: "Undershoot",
    });

    const result = await strategy.proposePatch({
      script: drive10mBaselineScript,
      metrics: run.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
      session: {
        sessionId: "sess-local-ai",
        sourceText: "drive 10 meters",
        intent: drive10mMissionIntent,
        initialScript: drive10mBaselineScript,
        latestRun: run,
        runs: [run],
        appliedInstructionPatches: [],
        maxRuns: 5,
      },
    });

    expect(result.status).toBe("patched");
    expect(result.patchSource).toBe("ai_controller");
    expect(result.patchedScript.commands[0]?.durationMs).toBe(49_427);
  });
});
