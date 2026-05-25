import { simpleCarV1RobotDefinition } from "@modubot/domain";
import { buildReachPointMissionIntent, defaultStartPose } from "@modubot/domain";
import { validateModuleScript } from "@modubot/dsl";
import { describe, expect, it } from "vitest";

import { compileReachPointMission } from "./compileReachPoint.js";

describe("compileReachPointMission", () => {
  it("builds drive-only script for on-axis target", () => {
    const start = defaultStartPose();
    const intent = buildReachPointMissionIntent({
      target: { x: start.x + 10, y: start.y },
      startPose: start,
    });

    const compiled = compileReachPointMission(intent, simpleCarV1RobotDefinition);
    expect(validateModuleScript(compiled.script, simpleCarV1RobotDefinition)).toEqual({ ok: true });
    expect(
      compiled.script.commands.every(
        (command) => command.speed === compiled.script.commands[0]?.speed,
      ),
    ).toBe(true);
  });

  it("builds turn + drive script for off-axis target", () => {
    const start = defaultStartPose();
    const intent = buildReachPointMissionIntent({
      target: { x: start.x, y: start.y + 10 },
      startPose: start,
    });

    const compiled = compileReachPointMission(intent, simpleCarV1RobotDefinition);
    expect(validateModuleScript(compiled.script, simpleCarV1RobotDefinition)).toEqual({ ok: true });

    const leftSpeeds = compiled.script.commands
      .filter((command) => command.moduleId === "left_motor")
      .map((command) => command.speed);
    const rightSpeeds = compiled.script.commands
      .filter((command) => command.moduleId === "right_motor")
      .map((command) => command.speed);

    expect(leftSpeeds.some((speed, index) => speed !== rightSpeeds[index])).toBe(true);
  });
});
