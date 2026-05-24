import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { deriveTrainingMetrics } from "../../scoring/deriveMetrics.js";
import { DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID } from "../constants.js";
import {
  driveDistanceDurationPatchStrategy,
  proposeDriveDistanceDurationPatch,
} from "./driveDistanceDurationPatchStrategy.js";
import { defaultInstructionPatchStrategy as defaultFromRegistry } from "./defaultPatchStrategy.js";

describe("@modubot/training instruction patch strategy", () => {
  it("default strategy is drive-distance duration heuristic", () => {
    expect(defaultFromRegistry.strategyId).toBe(DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID);
    expect(defaultFromRegistry.patchSource).toBe("heuristic_optimizer");
    expect(defaultFromRegistry).toBe(driveDistanceDurationPatchStrategy);
  });

  it("proposes motor instruction patch with source, targets, rationale, and candidate script", () => {
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const result = proposeDriveDistanceDurationPatch({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
    });

    expect(result.status).toBe("patched");
    expect(result.patchSource).toBe("heuristic_optimizer");
    expect(result.patchReason).toMatch(/^Undershoot: increased motor duration by \d+%\.$/);
    expect(result.patchedScript.commands[0]?.durationMs).toBeGreaterThan(14_000);

    expect(result.instructionPatch.source).toBe("heuristic_optimizer");
    expect(result.instructionPatch.rationale).toBe(result.patchReason);
    expect(result.instructionPatch.validationState).toBe("validated");
    expect(result.instructionPatch.changes).toHaveLength(2);

    for (const change of result.instructionPatch.changes) {
      expect(change.field).toBe("durationMs");
      expect(["left_motor", "right_motor"]).toContain(change.moduleId);
      expect(change.commandIndex).toBeDefined();
      expect(change.nextValue).toBeGreaterThan(change.previousValue);
    }
  });

  it("strategy registry proposePatch matches legacy entry point", () => {
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const viaStrategy = driveDistanceDurationPatchStrategy.proposePatch({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    const viaLegacy = proposeDriveDistanceDurationPatch({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    expect(viaStrategy.patchedScript).toEqual(viaLegacy.patchedScript);
    expect(viaStrategy.instructionPatch).toEqual(viaLegacy.instructionPatch);
  });
});
