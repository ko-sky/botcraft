import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import { drive10mMissionIntent } from "@modubot/domain";
import { createDefaultTrainingConfig } from "../schemas/config.js";
import { runTrainingLoop } from "../loop/runTrainingLoop.js";
import { DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID } from "../patching/constants.js";
import { buildTrainingCompatibilityView } from "./trainingCompatibility.js";

describe("buildTrainingCompatibilityView", () => {
  it("maps heuristic loop result to instruction-oriented API fields", async () => {
    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-compat",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "drive 10 meters",
        targetDistanceMeters: 10,
        toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        maxRuns: 2,
      }),
      runSimulation: () => ({ result: createBaselineUndershootResult(), reason: "Undershoot" }),
    });

    const view = buildTrainingCompatibilityView(result);

    expect(view.trainingStrategy).toEqual({
      strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
      patchSource: "heuristic_optimizer",
      description: "Drive-distance motor duration heuristic (EPIC-07)",
    });
    expect(view.appliedInstructionPatches).toHaveLength(1);
    expect(view.lastInstructionPatch?.source).toBe("heuristic_optimizer");
    expect(view.lastInstructionPatch?.rationale).toContain("Undershoot");
    expect(view.instructionView.versions).toHaveLength(result.session.runs.length);
    expect(view.instructionView.bestKnown).not.toBeNull();
    expect(view.localAi).toEqual({
      enabled: false,
      available: false,
      reason: "not_implemented",
    });
  });
});
