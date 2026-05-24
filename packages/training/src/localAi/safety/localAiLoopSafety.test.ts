import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { drive10mMissionIntent } from "@modubot/domain";
import { createDefaultTrainingConfig } from "../../schemas/config.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../constants.js";
import type { LocalAiControllerClient } from "../client/types.js";
import { createLocalAiControllerPatchStrategy } from "../strategy/localAiControllerPatchStrategy.js";
import { runTrainingLoop } from "../../loop/runTrainingLoop.js";

function buildConfig() {
  return createDefaultTrainingConfig({
    sessionId: "sess-local-ai-safety",
    robotId: simpleCarV1RobotDefinition.robotId,
    sourceText: "drive 10 meters",
    targetDistanceMeters: 10,
    toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    maxRuns: 5,
  });
}

describe("local AI loop safety", () => {
  it("does not simulate again when AI proposal is rejected", async () => {
    const simulationDurations: number[] = [];

    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async () => ({
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.2,
          rationale: "Invalid previous value",
          changes: [
            {
              moduleId: "left_motor",
              field: "durationMs",
              previousValue: 1,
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
        experienceCount: 0,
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

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(),
      patchStrategy: createLocalAiControllerPatchStrategy({ client }),
      runSimulation: (script) => {
        simulationDurations.push(script.commands[0]?.durationMs ?? 0);
        return { result: createBaselineUndershootResult(), reason: "Undershoot" };
      },
    });

    expect(simulationDurations).toEqual([14_000]);
    expect(result.stopReason).toBe("patch_rejected");
    expect(result.session.runs).toHaveLength(1);
    expect(result.appliedInstructionPatches).toHaveLength(0);
  });

  it("validates AI patches through DSL before accepting patched script", async () => {
    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async (context) => {
        const command = context.currentCandidate.script.commands[0]!;

        return {
          proposal: {
            outcome: "proposal",
            policyHeadId: "motor_duration_v1",
            patchSource: "ai_controller",
            strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
            confidence: 0.75,
            rationale: "Bounded duration scale",
            changes: [
              {
                moduleId: command.moduleId,
                commandIndex: 0,
                field: "durationMs",
                previousValue: command.durationMs,
                nextValue: Math.round(command.durationMs * 3.531),
                scaleFactor: 3.531,
              },
              {
                moduleId: "right_motor",
                commandIndex: 1,
                field: "durationMs",
                previousValue: context.currentCandidate.script.commands[1]!.durationMs,
                nextValue: Math.round(
                  context.currentCandidate.script.commands[1]!.durationMs * 3.531,
                ),
                scaleFactor: 3.531,
              },
            ],
          },
        };
      },
      train: async () => ({
        status: "accepted_stub",
        message: "ok",
        policyHeadId: "motor_duration_v1",
        weightsUpdated: false,
        experienceCount: 0,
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

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(),
      patchStrategy: createLocalAiControllerPatchStrategy({ client }),
      runSimulation: (script) => {
        if (script.commands[0]?.durationMs === 14_000) {
          return { result: createBaselineUndershootResult(), reason: "Undershoot" };
        }

        return {
          result: createBaselineUndershootResult({
            actualDistanceMeters: 9.999,
            errorMeters: -0.001,
            status: "failed",
          }),
          reason: "Near target",
        };
      },
    });

    expect(result.session.runs.length).toBeGreaterThanOrEqual(2);
    expect(result.appliedInstructionPatches[0]?.validationState).toBe("validated");
    expect(result.appliedInstructionPatches[0]?.source).toBe("ai_controller");
  });
});
