import { describe, expect, it } from "vitest";

import {
  aiRunRequestSchema,
  aiRunResponseDataSchema,
  aiTrainRequestSchema,
  aiTrainResponseDataSchema,
} from "./aiApi.js";

describe("aiApi contracts", () => {
  it("aiRunRequestSchema accepts missionText without strategy field", () => {
    const parsed = aiRunRequestSchema.parse({ missionText: "drive 10 meters" });

    expect(parsed.missionText).toBe("drive 10 meters");
    expect(parsed.targetPoint).toBeUndefined();
  });

  it("aiTrainRequestSchema accepts maxRuns without trainingStrategy", () => {
    const parsed = aiTrainRequestSchema.parse({
      missionText: "drive 10 meters",
      maxRuns: 5,
    });

    expect(parsed.maxRuns).toBe(5);
  });

  it("aiRunResponseDataSchema enforces inference learning evidence", () => {
    const sample = {
      mode: "inference" as const,
      sourceText: "drive 10 meters",
      robotId: "simple_car_v1" as const,
      intent: {
        type: "drive_distance" as const,
        direction: "forward" as const,
        distanceMeters: 10,
        toleranceMeters: 0.2,
      },
      compile: {
        initialScript: {
          scriptId: "s",
          robotId: "simple_car_v1",
          version: "1.0.0",
          commands: [
            { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
            { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
          ],
        },
        prettyScript: "left_motor.rotate(...)",
        compileNotes: [],
        strategy: { id: "drive_distance_v1", description: "test" },
      },
      policy: {
        before: { policyVersion: 3, checkpointId: "policy-v3" },
        after: { policyVersion: 3, checkpointId: "policy-v3" },
        trainUpdateApplied: false as const,
      },
      attempt: {
        runId: "run-0",
        runIndex: 0,
        scriptVersion: "1.0.0",
        script: {
          scriptId: "s",
          robotId: "simple_car_v1",
          version: "1.0.0",
          commands: [
            { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
            { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
          ],
        },
        status: "completed" as const,
        metrics: {
          missionStatus: "success" as const,
          actualDistanceMeters: 9.9,
          targetDistanceMeters: 10,
          toleranceMeters: 0.2,
          errorMeters: -0.1,
          absoluteDistanceErrorMeters: 0.1,
          distanceDeviation: "on_target" as const,
          durationMs: 14_000,
          batteryUsedWh: 1,
          telemetrySampleCount: 1,
          reason: null,
        },
        score: {
          value: 100,
          success: true,
          absoluteDistanceErrorMeters: 0.1,
          signedDistanceErrorMeters: -0.1,
          distanceDeviation: "on_target" as const,
          batteryUsedWh: 1,
          durationMs: 14_000,
        },
        missionStatus: "success" as const,
        reason: null,
        telemetrySummary: {
          sampleCount: 1,
          durationMs: 14_000,
          finalDistanceMeters: 9.9,
          finalVelocityMps: 0,
          finalBatteryRemainingWh: 99,
        },
      },
      executionScript: {
        scriptId: "s",
        robotId: "simple_car_v1",
        version: "1.0.0",
        commands: [
          { moduleId: "left_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
          { moduleId: "right_motor", op: "ROTATE" as const, speed: 0.7, durationMs: 14_000 },
        ],
      },
      instructionPatch: null,
      safetyRecovery: { applied: false },
      learning: {
        mode: "inference" as const,
        trainUpdateApplied: false as const,
        trainCalled: false as const,
        experiencesSubmitted: 0 as const,
      },
    };

    expect(aiRunResponseDataSchema.parse(sample).learning.trainUpdateApplied).toBe(false);
  });

  it("aiTrainResponseDataSchema requires learning mode", () => {
    expect(() =>
      aiTrainResponseDataSchema.parse({
        mode: "inference",
      }),
    ).toThrow();
  });
});
