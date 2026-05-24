import { describe, expect, it } from "vitest";

import {
  createBaselineUndershootResult,
  createSuccessfulRunResult,
  drive10mBaselineScript,
} from "../fixtures/drive10mBaseline.js";
import { DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID } from "../patching/constants.js";
import { patchModuleScriptFromMetrics } from "../patching/patchModuleScript.js";
import { buildTrainingRun } from "../scoring/buildTrainingRun.js";
import { deriveTrainingMetrics } from "../scoring/deriveMetrics.js";
import { selectBestRun } from "../scoring/selectBestRun.js";
import { simpleCarV1RobotDefinition } from "../fixtures/simpleCarRobot.js";
import {
  bestKnownToModuleScript,
  buildInstructionSessionView,
  candidateToModuleScript,
  toBestKnownInstruction,
  toInstructionCandidate,
  toInstructionPatchFromModuleScriptPatchResult,
  toInstructionVersionFromTrainingRun,
} from "./adapters.js";

const TARGET_METERS = 10;
const TOLERANCE_METERS = 0.2;

describe("instruction compatibility adapters", () => {
  it("wraps ModuleScript as instruction candidate without mutating script payload", () => {
    const candidate = toInstructionCandidate(drive10mBaselineScript);

    expect(candidate.script).toStrictEqual(drive10mBaselineScript);
    expect(candidate.versionLabel).toBe(drive10mBaselineScript.version);
    expect(candidate.validationState).toBe("validated");
    expect(candidateToModuleScript(candidate)).toStrictEqual(drive10mBaselineScript);
  });

  it("maps ModuleScriptPatchResult to InstructionPatch with rationale", () => {
    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
    });

    const patchResult = patchModuleScriptFromMetrics({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    expect(patchResult.status).toBe("patched");

    const instructionPatch = toInstructionPatchFromModuleScriptPatchResult(patchResult);

    expect(instructionPatch.source).toBe("heuristic_optimizer");
    expect(instructionPatch.strategyId).toBe(DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID);
    expect(instructionPatch.rationale).toBe(patchResult.patchReason);
    expect(instructionPatch.validationState).toBe("validated");
    expect(instructionPatch.changes).toHaveLength(2);
    expect(instructionPatch.changes[0]?.field).toBe("durationMs");
  });

  it("maps TrainingRun to InstructionVersion with simulation outcome ref", () => {
    const run = buildTrainingRun({
      runId: "session-run-0",
      runIndex: 0,
      scriptVersion: drive10mBaselineScript.version,
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
      reason: null,
    });

    const version = toInstructionVersionFromTrainingRun(run);

    expect(version.versionId).toBe(run.runId);
    expect(version.candidate.script).toStrictEqual(drive10mBaselineScript);
    expect(version.simulationOutcome.actualDistanceMeters).toBeCloseTo(2.832, 3);
    expect(version.score).toStrictEqual(run.score);
  });

  it("maps bestScript + bestRun to best known instruction matching legacy script", () => {
    const run0 = buildTrainingRun({
      runId: "session-run-0",
      runIndex: 0,
      scriptVersion: "1.0.0",
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
      reason: null,
    });

    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
    });

    const patchResult = patchModuleScriptFromMetrics({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    const patchedScript = patchResult.patchedScript;

    const run1 = buildTrainingRun({
      runId: "session-run-1",
      runIndex: 1,
      scriptVersion: patchedScript.version,
      script: patchedScript,
      result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
      reason: null,
    });

    const bestRun = selectBestRun([run0, run1])!;
    const bestKnown = toBestKnownInstruction(patchedScript, bestRun, [run0, run1])!;

    expect(bestKnownToModuleScript(bestKnown)).toStrictEqual(patchedScript);
    expect(bestKnown.selectionReason).toBe(bestRun.selectionReason);
    expect(bestKnown.simulationOutcome.missionStatus).toBe("success");
  });

  it("buildInstructionSessionView preserves bestScript semantics", () => {
    const run0 = buildTrainingRun({
      runId: "session-run-0",
      runIndex: 0,
      scriptVersion: drive10mBaselineScript.version,
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
      reason: null,
    });

    const metrics = deriveTrainingMetrics({
      result: createBaselineUndershootResult(),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
    });

    const patchResult = patchModuleScriptFromMetrics({
      script: drive10mBaselineScript,
      metrics,
      robot: simpleCarV1RobotDefinition,
    });

    const run1 = buildTrainingRun({
      runId: "session-run-1",
      runIndex: 1,
      scriptVersion: patchResult.patchedScript.version,
      script: patchResult.patchedScript,
      result: createSuccessfulRunResult({ actualDistanceMeters: 10.04 }),
      targetDistanceMeters: TARGET_METERS,
      toleranceMeters: TOLERANCE_METERS,
      reason: null,
    });

    const bestRun = selectBestRun([run0, run1]);
    const bestScript = patchResult.patchedScript;

    const view = buildInstructionSessionView({
      session: {
        sessionId: "session-1",
        config: {
          sessionId: "session-1",
          robotId: "simple_car_v1",
          sourceText: "drive 10 meters",
          maxRuns: 5,
          stopOnSuccess: true,
          minImprovementMeters: 0.01,
          targetDistanceMeters: TARGET_METERS,
          toleranceMeters: TOLERANCE_METERS,
        },
        status: "completed",
        runs: [run0, run1],
        bestRun,
        issues: [],
      },
      initialScript: drive10mBaselineScript,
      bestScript,
      finalStatus: "completed",
      stopReason: "success",
      stopMessage: "Mission succeeded inside tolerance band.",
    });

    expect(view.initialCandidate.script).toStrictEqual(drive10mBaselineScript);
    expect(view.versions).toHaveLength(2);
    expect(bestKnownToModuleScript(view.bestKnown)).toStrictEqual(bestScript);
  });
});
