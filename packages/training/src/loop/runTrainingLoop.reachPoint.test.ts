import { centeredStartPose, computeReachPointPlan, defaultSimulationConfig } from "@modubot/domain";
import { compileReachPointMission } from "@modubot/compiler";
import { parseDifferentialDrivePhases } from "@modubot/dsl";
import { runDriveDistanceSimulation } from "@modubot/sim";
import { describe, expect, it } from "vitest";

import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import { createDefaultTrainingConfig } from "../schemas/config.js";
import { reachPointPhasePatchStrategy } from "../patching/strategy/reachPointPhasePatchStrategy.js";
import { runTrainingLoop } from "./runTrainingLoop.js";

describe("@modubot/training runTrainingLoop reach_point_2d", () => {
  const target = { x: 21.95, y: 15.76 };
  const intent = {
    type: "reach_point_2d" as const,
    target,
    startPose: centeredStartPose(),
    toleranceMeters: 0.2,
  };
  const plan = computeReachPointPlan(intent);
  const world = {
    type: "flat_2d" as const,
    startPosition: { x: intent.startPose.x, y: intent.startPose.y },
    initialHeadingRad: intent.startPose.headingRad,
    targets: [
      {
        type: "target_point" as const,
        point: intent.target,
        toleranceMeters: intent.toleranceMeters,
      },
    ],
  };

  it("runs multiple attempts and patches drive phase after acceptable heading undershoot", async () => {
    const compiled = compileReachPointMission(intent, simpleCarV1RobotDefinition);
    const phases = parseDifferentialDrivePhases(compiled.script.commands)!;
    const initialDriveDuration = phases.find(
      (phase) => phase.kind === "straight_drive",
    )!.durationMs;
    const initialTurnDuration = phases.find((phase) => phase.kind === "turn_in_place")!.durationMs;

    const result = await runTrainingLoop({
      initialScript: compiled.script,
      robot: simpleCarV1RobotDefinition,
      intent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-reach-point-calibration",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "Reach point calibration",
        targetDistanceMeters: plan.driveDistanceMeters,
        toleranceMeters: intent.toleranceMeters,
        maxRuns: 6,
      }),
      patchStrategy: reachPointPhasePatchStrategy,
      runSimulation: (script) => {
        const output = runDriveDistanceSimulation({
          robot: simpleCarV1RobotDefinition,
          mission: intent,
          world,
          config: { ...defaultSimulationConfig, maxDurationMs: 120_000 },
          script,
        });

        return {
          result: output.result,
          reason: output.reason ?? null,
        };
      },
    });

    expect(result.session.runs.length).toBeGreaterThan(1);

    const firstRun = result.session.runs[0]!;
    const secondRun = result.session.runs[1]!;

    expect(firstRun.metrics.reachPoint).toBeDefined();
    expect(firstRun.metrics.distanceToTargetMeters).toBeDefined();

    const secondPhases = parseDifferentialDrivePhases(secondRun.script.commands)!;
    const secondDrive = secondPhases.find((phase) => phase.kind === "straight_drive")!;
    const secondTurn = secondPhases.find((phase) => phase.kind === "turn_in_place")!;

    if (Math.abs(firstRun.metrics.reachPoint!.headingErrorRad) <= 0.3) {
      expect(secondDrive.durationMs).not.toBe(initialDriveDuration);
      expect(secondTurn.durationMs).toBe(initialTurnDuration);
    }

    const lastRun = result.session.runs.at(-1)!;
    expect(lastRun.metrics.distanceToTargetMeters ?? Infinity).toBeLessThanOrEqual(
      firstRun.metrics.distanceToTargetMeters ?? Infinity,
    );
    expect(result.session.runs.some((run) => run.missionStatus === "success")).toBe(true);
  }, 30_000);
});
