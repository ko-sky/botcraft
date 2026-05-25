import {
  buildReachPointMissionIntent,
  defaultStartPose,
  simpleCarV1RobotDefinition,
} from "@modubot/domain";
import { compileMissionIntent } from "@modubot/compiler";
import { describe, expect, it } from "vitest";

import { runDriveDistanceSimulation } from "./engine/runSimulation.js";

describe("@modubot/sim reach point missions", () => {
  it("does not mark off-axis false success from scalar travelled distance alone", () => {
    const start = defaultStartPose();
    const intent = buildReachPointMissionIntent({
      target: { x: start.x, y: start.y + 10 },
      startPose: start,
    });
    const compiled = compileMissionIntent(intent, simpleCarV1RobotDefinition);
    if (!compiled.ok) {
      throw new Error("Expected successful compile");
    }

    const output = runDriveDistanceSimulation({
      robot: simpleCarV1RobotDefinition,
      mission: intent,
      world: {
        type: "flat_2d",
        startPosition: { x: start.x, y: start.y },
        initialHeadingRad: start.headingRad,
        targets: [
          {
            type: "target_point",
            x: intent.target.x,
            y: intent.target.y,
            toleranceMeters: intent.toleranceMeters,
          },
        ],
      },
      config: { tickMs: 16, telemetryIntervalMs: 16, maxDurationMs: 120_000 },
      script: compiled.script,
    });

    expect(output.result.distanceToTargetMeters).toBeDefined();
    expect(output.result.status).toBe("failed");
    expect(output.result.actualDistanceMeters).not.toBeCloseTo(10, 0);
  });
});
