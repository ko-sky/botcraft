import { describe, expect, it, vi } from "vitest";

import { createDefaultTrainingConfig } from "../schemas/config.js";
import {
  createBaselineUndershootResult,
  createFailedUndershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import { drive10mMissionIntent } from "@modubot/domain";
import * as patchStrategyModule from "../patching/strategy/driveDistanceDurationPatchStrategy.js";
import { buildModuleScriptPatchResult } from "../patching/buildPatchResult.js";
import { DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID } from "../patching/constants.js";
import { runTrainingLoop } from "./runTrainingLoop.js";

function buildConfig(maxRuns = 5) {
  return createDefaultTrainingConfig({
    sessionId: "sess-loop-test",
    robotId: simpleCarV1RobotDefinition.robotId,
    sourceText: "drive 10 meters",
    targetDistanceMeters: 10,
    toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    maxRuns,
  });
}

describe("@modubot/training runTrainingLoop", () => {
  it("runs baseline undershoot, patches script, and re-simulates with longer duration", async () => {
    const simulationCalls: number[] = [];

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(2),
      runSimulation: (script) => {
        simulationCalls.push(script.commands[0]?.durationMs ?? 0);

        if (simulationCalls.length === 1) {
          return { result: createBaselineUndershootResult(), reason: "Undershoot" };
        }

        return {
          result: createFailedUndershootResult({ actualDistanceMeters: 9.5 }),
          reason: "Undershoot",
        };
      },
    });

    expect(simulationCalls).toHaveLength(2);
    expect(simulationCalls[0]).toBe(14_000);
    expect(simulationCalls[1]).toBeGreaterThan(14_000);
    expect(result.session.runs).toHaveLength(2);
    expect(result.session.runs[1]?.script.commands[0]?.durationMs).toBeGreaterThan(14_000);
    expect(result.initialScript).toEqual(drive10mBaselineScript);
    expect(result.bestScript).not.toBeNull();
    expect(result.stopReason).toBe("max_runs_reached");
  });

  it("stops with no_improvement when consecutive runs fail to improve enough", async () => {
    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(5),
      runSimulation: () => ({ result: createBaselineUndershootResult() }),
    });

    expect(result.stopReason).toBe("no_improvement");
    expect(result.stopMessage).toBe("No further improvement above threshold.");
    expect(result.session.runs).toHaveLength(2);
  });

  it("reports worsening stop message when the latest patch regresses error", async () => {
    let callIndex = 0;

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(5),
      runSimulation: () => {
        callIndex += 1;

        if (callIndex === 1) {
          return { result: createBaselineUndershootResult() };
        }

        if (callIndex === 2) {
          return {
            result: createFailedUndershootResult({ actualDistanceMeters: 7.578 }),
          };
        }

        return {
          result: createFailedUndershootResult({ actualDistanceMeters: 0.713 }),
        };
      },
    });

    expect(result.stopReason).toBe("no_improvement");
    expect(result.stopMessage).toBe(
      "Last patch worsened absolute error by 6.865 m; best known instruction preserved.",
    );
    expect(result.stopMessage).not.toMatch(/improved by -/);
    expect(result.session.bestRun?.runId).toBe(result.session.runs[1]?.runId);
  });

  it("stops on success when a run enters the tolerance band", async () => {
    let callIndex = 0;

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(5),
      runSimulation: () => {
        callIndex += 1;

        if (callIndex === 1) {
          return { result: createBaselineUndershootResult() };
        }

        return { result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }) };
      },
    });

    expect(result.stopReason).toBe("success");
    expect(result.session.runs).toHaveLength(2);
    expect(result.session.bestRun?.missionStatus).toBe("success");
    expect(result.bestScript?.scriptId).toBe(result.session.runs[1]?.script.scriptId);
  });

  it("stops at maxRuns when mission never succeeds", async () => {
    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(3),
      runSimulation: (script) => ({
        result: createFailedUndershootResult({
          actualDistanceMeters: 2.832 + script.commands[0]!.durationMs / 100_000,
        }),
      }),
    });

    expect(result.stopReason).toBe("max_runs_reached");
    expect(result.session.runs).toHaveLength(3);
    expect(result.session.bestRun).not.toBeNull();
  });

  it("selects bestRun deterministically from run history", async () => {
    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(2),
      runSimulation: (script) => {
        const duration = script.commands[0]?.durationMs ?? 14_000;

        return {
          result: createFailedUndershootResult({
            actualDistanceMeters: duration / 2_000,
          }),
        };
      },
    });

    const bestRun = result.session.bestRun;
    expect(bestRun).not.toBeNull();

    const bestFromHistory = result.session.runs.reduce((best, run) =>
      run.score.value > best.score.value ? run : best,
    );

    expect(bestRun?.runId).toBe(bestFromHistory.runId);
    expect(result.bestScript).toEqual(bestFromHistory.script);
  });

  it("stops safely when patch is rejected", async () => {
    vi.spyOn(
      patchStrategyModule.driveDistanceDurationPatchStrategy,
      "proposePatch",
    ).mockReturnValueOnce(
      buildModuleScriptPatchResult({
        status: "rejected",
        strategyId: DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID,
        patchSource: "heuristic_optimizer",
        originalScript: drive10mBaselineScript,
        patchedScript: drive10mBaselineScript,
        patches: [],
        patchReason: "Patch rejected: resulting script failed DSL validation.",
        validationResult: {
          ok: false,
          issues: [{ code: "INVALID_DURATION", message: "durationMs must be greater than 0." }],
        },
        issues: [{ code: "INVALID_DURATION", message: "durationMs must be greater than 0." }],
      }),
    );

    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(5),
      runSimulation: () => ({ result: createBaselineUndershootResult() }),
    });

    vi.restoreAllMocks();

    expect(result.stopReason).toBe("patch_rejected");
    expect(result.session.runs).toHaveLength(1);
    expect(result.session.issues.length).toBeGreaterThan(0);
  });

  it("preserves scripts, scores, and telemetry summaries in run history", async () => {
    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(2),
      runSimulation: () => ({ result: createBaselineUndershootResult(), reason: "Undershoot" }),
    });

    for (const run of result.session.runs) {
      expect(run.script.commands.length).toBeGreaterThan(0);
      expect(run.score.value).toBeTypeOf("number");
      expect(run.telemetrySummary.sampleCount).toBe(0);
      expect(run.metrics.targetDistanceMeters).toBe(10);
    }
  });

  it("stops on simulation runner errors without throwing", async () => {
    const result = await runTrainingLoop({
      initialScript: drive10mBaselineScript,
      robot: simpleCarV1RobotDefinition,
      intent: drive10mMissionIntent,
      config: buildConfig(3),
      runSimulation: () => {
        throw new Error("sim boom");
      },
    });

    expect(result.stopReason).toBe("simulation_error");
    expect(result.finalStatus).toBe("failed");
    expect(result.session.runs).toHaveLength(0);
  });
});
