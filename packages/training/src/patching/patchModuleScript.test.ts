import { describe, expect, it } from "vitest";

import {
  DRIVE_10M_TOLERANCE_METERS,
  createBaselineUndershootResult,
  createFailedOvershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
} from "../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import { deriveTrainingMetrics } from "../scoring/deriveMetrics.js";
import { applyDurationPatchToScript } from "./applyDurationPatch.js";
import { computeDurationPatchScale, formatDurationPatchReason } from "./computeDurationScale.js";
import {
  PATCH_MAX_DURATION_SCALE,
  PATCH_MIN_DURATION_SCALE,
  PATCH_UNDERSHOOT_FALLBACK_INCREASE_PERCENT,
} from "./constants.js";
import { patchModuleScriptFromMetrics } from "./patchModuleScript.js";

describe("@modubot/training computeDurationPatchScale", () => {
  it("returns 1 for on-target missions", () => {
    const metrics = deriveTrainingMetrics({
      result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    expect(computeDurationPatchScale(metrics)).toBe(1);
  });

  it("increases duration scale proportionally for undershoot with clamping", () => {
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const scale = computeDurationPatchScale(metrics);

    expect(scale).toBeGreaterThan(1);
    expect(scale).toBeLessThanOrEqual(PATCH_MAX_DURATION_SCALE);
    expect(scale).toBeCloseTo(10 / 2.8324599364765253, 5);
  });

  it("decreases duration scale proportionally for overshoot with clamping", () => {
    const metrics = deriveTrainingMetrics({
      result: createFailedOvershootResult({ actualDistanceMeters: 10.5 }),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const scale = computeDurationPatchScale(metrics);

    expect(scale).toBeLessThan(1);
    expect(scale).toBeGreaterThanOrEqual(PATCH_MIN_DURATION_SCALE);
    expect(scale).toBeCloseTo(10 / 10.5, 5);
  });

  it("uses fallback increase when actual distance is zero on undershoot", () => {
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult({ actualDistanceMeters: 0, errorMeters: -10 }),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    expect(computeDurationPatchScale(metrics)).toBeCloseTo(
      1 + PATCH_UNDERSHOOT_FALLBACK_INCREASE_PERCENT / 100,
      5,
    );
  });
});

describe("@modubot/training applyDurationPatchToScript", () => {
  it("keeps left_motor and right_motor durations synchronized", () => {
    const { patchedScript } = applyDurationPatchToScript({
      script: drive10mBaselineScript,
      scaleFactor: 1.2,
    });

    const left = patchedScript.commands.find((command) => command.moduleId === "left_motor");
    const right = patchedScript.commands.find((command) => command.moduleId === "right_motor");

    expect(left?.durationMs).toBe(16_800);
    expect(right?.durationMs).toBe(left?.durationMs);
  });
});

describe("@modubot/training patchModuleScriptFromMetrics", () => {
  it("patches baseline undershoot script with increased motor duration", () => {
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const result = patchModuleScriptFromMetrics({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
    });

    expect(result.status).toBe("patched");
    expect(result.validationResult.ok).toBe(true);
    expect(result.patchReason).toMatch(/^Undershoot: increased motor duration by \d+%\.$/);
    expect(result.patches).toHaveLength(2);
    expect(result.patchSource).toBe("heuristic_optimizer");
    expect(result.instructionPatch.source).toBe("heuristic_optimizer");
    expect(result.instructionPatch.changes[0]?.commandIndex).toBe(0);
    expect(result.patchedScript.commands[0]?.durationMs).toBeGreaterThan(
      drive10mBaselineScript.commands[0]!.durationMs,
    );
    expect(result.patchedScript.scriptId).toContain("_p1");
  });

  it("decreases motor duration after overshoot", () => {
    const metrics = deriveTrainingMetrics({
      result: createFailedOvershootResult({ actualDistanceMeters: 10.5 }),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const result = patchModuleScriptFromMetrics({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    expect(result.status).toBe("patched");
    expect(result.validationResult.ok).toBe(true);
    expect(result.patchReason).toMatch(/^Overshoot: decreased motor duration by \d+%\.$/);
    expect(result.patchedScript.commands[0]?.durationMs).toBeLessThan(
      drive10mBaselineScript.commands[0]!.durationMs,
    );
  });

  it("returns no_patch when mission already succeeded inside tolerance", () => {
    const metrics = deriveTrainingMetrics({
      result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const result = patchModuleScriptFromMetrics({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    expect(result.status).toBe("no_patch");
    expect(result.patches).toHaveLength(0);
    expect(result.patchedScript).toEqual(drive10mBaselineScript);
    expect(result.patchReason).toBe(formatDurationPatchReason("on_target", 1));
  });

  it("rejects invalid original scripts safely without throwing", () => {
    const invalidScript = {
      ...drive10mBaselineScript,
      robotId: "unknown_robot_v9",
    };
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const result = patchModuleScriptFromMetrics({
      script: invalidScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    expect(result.status).toBe("rejected");
    expect(result.validationResult.ok).toBe(false);
    expect(result.patchReason).toBe("Patch rejected: resulting script failed DSL validation.");
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.patchedScript).toEqual(invalidScript);
  });

  it("rejects scripts with incompatible motor durations before patching", () => {
    const asymmetricScript = {
      ...drive10mBaselineScript,
      commands: [
        { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
        { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 15_000 },
      ],
    };
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const result = patchModuleScriptFromMetrics({
      script: asymmetricScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    expect(result.status).toBe("rejected");
    expect(result.validationResult.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === "INCOMPATIBLE_DIFFERENTIAL_PHASES")).toBe(
      true,
    );
  });

  it("preserves robotId, op, module structure, and speed while patching duration", () => {
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    });

    const result = patchModuleScriptFromMetrics({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    expect(result.patchedScript.robotId).toBe(drive10mBaselineScript.robotId);
    expect(result.patchedScript.commands).toHaveLength(drive10mBaselineScript.commands.length);

    for (const command of result.patchedScript.commands) {
      expect(command.op).toBe("ROTATE");
      expect(command.speed).toBe(0.7);
      expect(["left_motor", "right_motor"]).toContain(command.moduleId);
      expect(command.durationMs).toBeGreaterThan(0);
      expect(command.speed).toBeGreaterThanOrEqual(-1);
      expect(command.speed).toBeLessThanOrEqual(1);
    }
  });
});
