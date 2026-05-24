import {
  drive10mMissionIntent,
  drive10mSimulationConfig,
  drive10mWorldDefinition,
} from "@modubot/domain";
import { runDriveDistanceSimulation } from "@modubot/sim";
import { describe, expect, it } from "vitest";

import { drive10mBaselineScript } from "../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import { createDefaultTrainingConfig } from "../schemas/config.js";
import { runTrainingLoop } from "./runTrainingLoop.js";

describe("@modubot/training runTrainingLoop sim integration", () => {
  it("improves baseline undershoot across patched runs using injected sim runner", async () => {
    const simulationCalls: string[] = [];

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-sim-integration",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: "drive 10 meters",
        targetDistanceMeters: drive10mMissionIntent.distanceMeters,
        toleranceMeters: drive10mMissionIntent.toleranceMeters,
        maxRuns: 5,
      }),
      runSimulation: (script) => {
        simulationCalls.push(script.scriptId);

        const output = runDriveDistanceSimulation({
          robot: simpleCarV1RobotDefinition,
          mission: drive10mMissionIntent,
          world: drive10mWorldDefinition,
          config: drive10mSimulationConfig,
          script,
        });

        return {
          result: output.result,
          reason: output.reason ?? null,
        };
      },
    });

    expect(simulationCalls.length).toBeGreaterThanOrEqual(2);
    expect(result.session.runs[0]?.metrics.actualDistanceMeters).toBeCloseTo(2.8324599364765253, 5);
    expect(result.session.runs.at(-1)?.metrics.actualDistanceMeters ?? 0).toBeGreaterThan(
      result.session.runs[0]!.metrics.actualDistanceMeters,
    );
    expect(result.session.bestRun).not.toBeNull();
    expect(result.bestScript).not.toBeNull();
  });
});
