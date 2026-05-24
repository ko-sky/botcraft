import { simpleCarV1RobotDefinition } from "@modubot/domain";
import { parseAndCompileMission } from "@modubot/compiler";
import { createDefaultTrainingConfig, runTrainingLoop } from "@modubot/training";
import { runDriveDistanceSimulation } from "@modubot/sim";
import { describe, expect, it } from "vitest";

import { buildMvpWorldForMission, resolveMvpSimulationConfig } from "../services/mvpSimulation.js";
import {
  buildTrainingRunResponseData,
  localAiCompatibilitySchema,
  trainingPatchStrategySchema,
  trainingRunResponseDataSchema,
} from "./trainingApi.js";

describe("training API response compatibility", () => {
  it("builds additive instruction and strategy fields without altering legacy keys", async () => {
    const compiled = parseAndCompileMission("drive 10 meters", simpleCarV1RobotDefinition);
    expect(compiled.status).toBe("success");
    if (compiled.status !== "success") {
      return;
    }

    const loopResult = await runTrainingLoop({
      initialScript: compiled.script,
      robot: simpleCarV1RobotDefinition,
      intent: compiled.intent,
      config: createDefaultTrainingConfig({
        sessionId: "sess-api-compat",
        robotId: simpleCarV1RobotDefinition.robotId,
        sourceText: compiled.sourceText,
        targetDistanceMeters: compiled.intent.distanceMeters,
        toleranceMeters: compiled.intent.toleranceMeters,
        maxRuns: 2,
      }),
      runSimulation: (script) => {
        const output = runDriveDistanceSimulation({
          robot: simpleCarV1RobotDefinition,
          mission: compiled.intent,
          world: buildMvpWorldForMission(compiled.intent),
          config: resolveMvpSimulationConfig(),
          script,
        });

        return {
          result: output.result,
          reason: output.reason ?? null,
        };
      },
    });

    const data = buildTrainingRunResponseData({
      sessionId: "sess-api-compat",
      sourceText: compiled.sourceText,
      intent: compiled.intent,
      initialScript: compiled.script,
      loopResult,
      prettyScript: compiled.prettyScript,
      compileNotes: compiled.notes,
      strategy: compiled.strategy,
    });

    expect(() => trainingRunResponseDataSchema.parse(data)).not.toThrow();
    expect(data.bestScript).toEqual(loopResult.bestScript);
    expect(data.runs).toEqual(loopResult.session.runs);
    expect(data.trainingStrategy.patchSource).toBe("heuristic_optimizer");
    expect(data.trainingStrategy.id).toBe("drive_distance_duration_v1");
    expect(data.appliedInstructionPatches.length).toBeGreaterThanOrEqual(1);
    expect(data.lastInstructionPatch?.rationale).toContain("Undershoot");
    expect(data.instructionView.bestKnown?.candidate.script).toEqual(data.bestScript);
    expect(data.localAi).toEqual(
      localAiCompatibilitySchema.parse({
        enabled: false,
        available: false,
        reason: "not_implemented",
      }),
    );
    expect(data.strategy).toEqual(compiled.strategy);
    expect(trainingPatchStrategySchema.parse(data.trainingStrategy).patchSource).toBe(
      "heuristic_optimizer",
    );
  });
});
