import { drive10mMissionIntent } from "@modubot/domain";

import {
  DRIVE_10M_TOLERANCE_METERS,
  createFailedUndershootResult,
  createFailedOvershootResult,
  drive10mBaselineScript,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { buildTrainingRun } from "../../scoring/buildTrainingRun.js";
import type { TrainingRun } from "../../schemas/run.js";
import { buildLocalAiControllerContext } from "../boundary/buildContext.js";
import { createDefaultTrainingConfig } from "../../schemas/config.js";
import type { InstructionPatchStrategySessionContext } from "../../patching/strategy/types.js";
import type { ModuleScript } from "@modubot/dsl";

/** Observed EPIC-09.1 drive 10 m run history anchors. */
export const EPIC091_RUN_0 = {
  durationMs: 14_000,
  actualDistanceMeters: 2.832,
} as const;

export const EPIC091_RUN_1 = {
  durationMs: 37_466,
  actualDistanceMeters: 7.578,
} as const;

export const EPIC091_RUN_2 = {
  durationMs: 100_284,
  actualDistanceMeters: 20.287,
} as const;

export const EPIC091_OBSERVED_SCALE = EPIC091_RUN_1.durationMs / EPIC091_RUN_0.durationMs;
export const EPIC091_HEURISTIC_SCALE_AFTER_RUN_1 = 10 / EPIC091_RUN_1.actualDistanceMeters;

function cloneScriptWithDuration(durationMs: number): ModuleScript {
  return {
    ...drive10mBaselineScript,
    commands: drive10mBaselineScript.commands.map((command) => ({
      ...command,
      durationMs,
    })),
  };
}

export function buildDrive10mTrainingRun(params: {
  runId: string;
  runIndex: number;
  actualDistanceMeters: number;
  durationMs: number;
  script?: ModuleScript;
}): TrainingRun {
  const isOvershoot = params.actualDistanceMeters > 10;
  const result = isOvershoot
    ? createFailedOvershootResult({
        actualDistanceMeters: params.actualDistanceMeters,
        durationMs: params.durationMs,
      })
    : createFailedUndershootResult({
        actualDistanceMeters: params.actualDistanceMeters,
        durationMs: params.durationMs,
      });

  return buildTrainingRun({
    runId: params.runId,
    runIndex: params.runIndex,
    scriptVersion: (params.script ?? drive10mBaselineScript).version,
    script: params.script ?? drive10mBaselineScript,
    result,
    targetDistanceMeters: 10,
    toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
    reason: isOvershoot ? "Overshoot" : "Undershoot",
  });
}

export function buildDrive10mSuggestContext(params: {
  sessionId: string;
  runs: TrainingRun[];
  latestRun: TrainingRun;
  currentScript: ModuleScript;
  appliedPatches?: ReturnType<typeof buildLocalAiControllerContext>["appliedPatches"];
  patchSequence?: number;
}) {
  return buildLocalAiControllerContext({
    sessionId: params.sessionId,
    sourceText: "drive 10 meters",
    robot: simpleCarV1RobotDefinition,
    mission: drive10mMissionIntent,
    currentScript: params.currentScript,
    latestRun: params.latestRun,
    ...(params.patchSequence !== undefined ? { patchSequence: params.patchSequence } : {}),
    loopResult: {
      session: {
        sessionId: params.sessionId,
        config: createDefaultTrainingConfig({
          sessionId: params.sessionId,
          robotId: simpleCarV1RobotDefinition.robotId,
          sourceText: "drive 10 meters",
          targetDistanceMeters: 10,
          toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        }),
        status: "running",
        runs: params.runs,
        bestRun: null,
        issues: [],
      },
      initialScript: drive10mBaselineScript,
      bestScript: null,
      appliedInstructionPatches: params.appliedPatches ?? [],
    },
  });
}

export function buildDrive10mRun0Context(sessionId = "sess-epic091") {
  const run0 = buildDrive10mTrainingRun({
    runId: "run-0",
    runIndex: 0,
    ...EPIC091_RUN_0,
  });

  return buildDrive10mSuggestContext({
    sessionId,
    runs: [run0],
    latestRun: run0,
    currentScript: drive10mBaselineScript,
    patchSequence: 0,
  });
}

export function buildDrive10mRun1Context(sessionId = "sess-epic091") {
  const run0 = buildDrive10mTrainingRun({
    runId: "run-0",
    runIndex: 0,
    ...EPIC091_RUN_0,
  });
  const script1 = cloneScriptWithDuration(EPIC091_RUN_1.durationMs);
  const run1 = buildDrive10mTrainingRun({
    runId: "run-1",
    runIndex: 1,
    ...EPIC091_RUN_1,
    script: script1,
  });

  return buildDrive10mSuggestContext({
    sessionId,
    runs: [run0, run1],
    latestRun: run1,
    currentScript: script1,
    patchSequence: 1,
  });
}

export function buildDrive10mPatchStrategySession(params: {
  sessionId?: string;
  runs: TrainingRun[];
  latestRun: TrainingRun;
  appliedInstructionPatches?: InstructionPatchStrategySessionContext["appliedInstructionPatches"];
  maxRuns?: number;
}): InstructionPatchStrategySessionContext {
  return {
    sessionId: params.sessionId ?? "sess-epic091",
    sourceText: "drive 10 meters",
    intent: drive10mMissionIntent,
    initialScript: drive10mBaselineScript,
    latestRun: params.latestRun,
    runs: params.runs,
    appliedInstructionPatches: params.appliedInstructionPatches ?? [],
    maxRuns: params.maxRuns ?? 5,
  };
}
