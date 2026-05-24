import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { drive10mMissionIntent } from "@modubot/domain";
import { createDefaultTrainingConfig } from "../../schemas/config.js";
import { PATCH_MAX_DURATION_SCALE, PATCH_MIN_DURATION_SCALE } from "../../patching/constants.js";
import { createStatefulLocalAiControllerClient } from "../client/statefulMock.js";
import { createLocalAiControllerPatchStrategy } from "../strategy/localAiControllerPatchStrategy.js";
import { runTrainingLoop } from "../../loop/runTrainingLoop.js";

function buildConfig() {
  return createDefaultTrainingConfig({
    sessionId: "sess-learning-safety",
    robotId: simpleCarV1RobotDefinition.robotId,
    sourceText: "drive 10 meters",
    targetDistanceMeters: 10,
    toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    maxRuns: 5,
  });
}

describe("EPIC-09 local AI learning safety", () => {
  it("returns bounded InstructionPatch after updated policy state", async () => {
    const client = createStatefulLocalAiControllerClient();

    await client.train([
      {
        sessionId: "warmup",
        runId: "run-0",
        reward: 0.5,
        policyHeadId: "motor_duration_v1",
        heuristicScaleHint: 3.531,
      },
    ]);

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

    const aiPatch = result.appliedInstructionPatches.find(
      (patch) => patch.source === "ai_controller",
    );
    expect(aiPatch).toBeDefined();
    expect(aiPatch?.validationState).toBe("validated");

    for (const change of aiPatch?.changes ?? []) {
      if (change.scaleFactor !== undefined) {
        expect(change.scaleFactor).toBeGreaterThanOrEqual(PATCH_MIN_DURATION_SCALE);
        expect(change.scaleFactor).toBeLessThanOrEqual(PATCH_MAX_DURATION_SCALE);
      }
    }
  });

  it("train failure at API layer is out of loop scope — loop completes with validated patches", async () => {
    const client = createStatefulLocalAiControllerClient();
    client.train = async () => {
      throw new Error("train unavailable");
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
    expect(result.appliedInstructionPatches.some((patch) => patch.source === "ai_controller")).toBe(
      true,
    );
  });
});
