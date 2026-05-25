import { centeredStartPose } from "@modubot/domain";
import { compileReachPointMission } from "@modubot/compiler";
import { parseDifferentialDrivePhases } from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { buildTrainingRun } from "../../scoring/buildTrainingRun.js";
import {
  computeReachPointPhasePatchScale,
  proposeReachPointPhasePatch,
} from "./reachPointPhasePatchStrategy.js";
import { computeReachPointPlan } from "@modubot/domain";

describe("reachPointPhasePatchStrategy", () => {
  const intent = {
    type: "reach_point_2d" as const,
    target: { x: 19.84, y: 26.68 },
    startPose: centeredStartPose(),
    toleranceMeters: 0.2,
  };

  it("selects drive phase scale from along-track progress", () => {
    const plan = computeReachPointPlan(intent);
    const scale = computeReachPointPhasePatchScale({
      plan,
      attempt: {
        startPose: plan.startPose,
        targetPoint: intent.target,
        desiredHeadingRad: plan.desiredHeadingRad,
        plannedTurnAngleRad: plan.turnAngleRad,
        actualFinalHeadingRad: plan.desiredHeadingRad,
        headingErrorRad: 0.02,
        plannedDriveDistanceMeters: plan.driveDistanceMeters,
        travelledDistanceMeters: 1.534,
        alongTrackProgressMeters: 1.534,
        crossTrackErrorMeters: 0.05,
        finalPosition: { x: 23.541, y: 25.475 },
        finalDistanceToTargetMeters: 3.89,
        successRadiusMeters: 0.2,
        targetReached: false,
      },
    });

    expect(scale?.targetPhaseKind).toBe("straight_drive");
    expect(scale?.scaleFactor).toBeCloseTo(plan.driveDistanceMeters / 1.534, 1);
  });

  it("patches drive duration only when heading is acceptable", () => {
    const compiled = compileReachPointMission(intent, simpleCarV1RobotDefinition);
    const plan = computeReachPointPlan(intent);
    const run = buildTrainingRun({
      runId: "run-0",
      runIndex: 0,
      scriptVersion: compiled.script.version,
      script: compiled.script,
      result: {
        status: "failed",
        targetDistanceMeters: plan.driveDistanceMeters,
        actualDistanceMeters: 1.534,
        errorMeters: 3.69,
        durationMs: 9680,
        batteryUsedWh: 0.9,
        telemetry: [],
        distanceToTargetMeters: 3.89,
        finalPose: {
          x: 23.541,
          y: 25.475,
          headingRad: plan.desiredHeadingRad,
        },
      },
      targetDistanceMeters: plan.driveDistanceMeters,
      toleranceMeters: 0.2,
      missionIntent: intent,
    });

    const initialPhases = parseDifferentialDrivePhases(compiled.script.commands)!;
    const initialDrive = initialPhases.find((phase) => phase.kind === "straight_drive")!.durationMs;

    const patch = proposeReachPointPhasePatch({
      script: compiled.script,
      metrics: run.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
      session: {
        sessionId: "sess-phase",
        sourceText: "reach point",
        intent,
        initialScript: compiled.script,
        latestRun: run,
        runs: [run],
        appliedInstructionPatches: [],
        maxRuns: 5,
      },
    });

    expect(patch.status).toBe("patched");
    if (patch.status === "patched") {
      const patchedPhases = parseDifferentialDrivePhases(patch.patchedScript.commands)!;
      const patchedDrive = patchedPhases.find((phase) => phase.kind === "straight_drive")!;
      const patchedTurn = patchedPhases.find((phase) => phase.kind === "turn_in_place")!;

      expect(patchedDrive.durationMs).toBeGreaterThan(initialDrive);
      expect(patchedTurn.durationMs).toBe(
        initialPhases.find((phase) => phase.kind === "turn_in_place")!.durationMs,
      );
    }
  });
});
