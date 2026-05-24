import {
  drive10mSimulationConfig,
  drive10mWorldDefinition,
  type DriveDistanceMissionIntent,
} from "@modubot/domain";
import {
  buildStraightDriveSegmentCommands,
  getStraightDriveSegmentCount,
  getStraightDriveTotalDurationMs,
  splitDurationIntoSegments,
  type ModuleScript,
} from "@modubot/dsl";
import { runDriveDistanceSimulation } from "@modubot/sim";
import { describe, expect, it } from "vitest";

import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import { createDefaultTrainingConfig } from "../schemas/config.js";
import { runTrainingLoop } from "./runTrainingLoop.js";

const MISSION_TEXT = "drive 100 meters";
const TARGET_METERS = 100;
const TOLERANCE_METERS = 0.2;

const drive100mIntent: DriveDistanceMissionIntent = {
  type: "drive_distance",
  direction: "forward",
  distanceMeters: TARGET_METERS,
  toleranceMeters: TOLERANCE_METERS,
};

const drive100mInitialScript: ModuleScript = {
  scriptId: "compiled_drive_100m_fwd",
  robotId: simpleCarV1RobotDefinition.robotId,
  version: "1.0.0",
  commands: buildStraightDriveSegmentCommands({
    speed: 0.7,
    segmentDurationsMs: splitDurationIntoSegments(140_000),
  }),
};

describe("@modubot/training drive 100m segmentation", () => {
  it("heuristic training reaches 100m target within maxRuns", async () => {
    const result = await runTrainingLoop({
      initialScript: drive100mInitialScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive100mIntent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-drive-100m-heuristic",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: MISSION_TEXT,
        targetDistanceMeters: TARGET_METERS,
        toleranceMeters: TOLERANCE_METERS,
        maxRuns: 10,
      }),
      runSimulation: (script) => {
        const output = runDriveDistanceSimulation({
          robot: simpleCarV1RobotDefinition,
          mission: drive100mIntent,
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

    expect(result.session.bestRun?.missionStatus).toBe("success");
    expect(result.stopReason).toBe("success");
    expect(result.bestScript).not.toBeNull();

    const bestRun =
      result.session.runs.find((run) => run.runId === result.session.bestRun?.runId) ??
      result.session.runs.at(-1);
    const bestActual = bestRun?.metrics.actualDistanceMeters ?? 0;
    expect(bestActual).toBeGreaterThanOrEqual(TARGET_METERS - TOLERANCE_METERS);
    expect(bestActual).toBeLessThanOrEqual(TARGET_METERS + TOLERANCE_METERS);

    const bestScript = result.bestScript!;
    expect(getStraightDriveSegmentCount(bestScript.commands)).toBeGreaterThan(1);
    expect(getStraightDriveTotalDurationMs(bestScript.commands)).toBeGreaterThan(140_000);
  });
});
