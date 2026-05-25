import { validateModuleScript, type ModuleScript } from "@modubot/dsl";
import { isReachPointMissionIntent } from "@modubot/domain";

import type { InstructionPatch } from "../schemas/instructionPatchView.js";
import type { TrainingIssue } from "../schemas/issues.js";
import {
  trainingLoopResultSchema,
  type TrainingLoopResult,
  type TrainingLoopStopReason,
} from "../schemas/loop.js";
import type { TrainingSession } from "../schemas/session.js";
import type { TrainingRun } from "../schemas/run.js";
import { defaultInstructionPatchStrategy } from "../patching/strategy/defaultPatchStrategy.js";
import { canAttemptBracketRecovery } from "../patching/bracketRecovery/findDurationBracket.js";
import { formatNoImprovementStopMessage } from "../improvement/trainingImprovementCopy.js";
import { buildTrainingRun } from "../scoring/buildTrainingRun.js";
import { selectBestRun } from "../scoring/selectBestRun.js";
import type { RunTrainingLoopParams } from "./types.js";

function buildLoopStrategyMetadata(
  patchStrategy: NonNullable<RunTrainingLoopParams["patchStrategy"]>,
) {
  return {
    strategyId: patchStrategy.strategyId,
    patchSource: patchStrategy.patchSource,
    description: patchStrategy.description,
  };
}

function defaultStopMessage(stopReason: TrainingLoopStopReason): string {
  switch (stopReason) {
    case "success":
      return "Mission succeeded inside tolerance band.";
    case "max_runs_reached":
      return "Reached maxRuns limit.";
    case "patch_rejected":
      return "Patch rejected: resulting script failed DSL validation.";
    case "no_improvement":
      return "No further improvement possible.";
    case "simulation_error":
      return "Training loop stopped due to simulation or validation error.";
  }
}

function resolveBestScript(
  runs: readonly TrainingRun[],
  bestRun: ReturnType<typeof selectBestRun>,
): ModuleScript | null {
  if (bestRun === null) {
    return null;
  }

  return runs.find((run) => run.runId === bestRun.runId)?.script ?? null;
}

function appendIssues(
  issues: TrainingIssue[],
  nextIssues: TrainingIssue[],
  runIndex?: number,
): void {
  for (const issue of nextIssues) {
    issues.push({
      ...issue,
      ...(runIndex !== undefined && issue.runIndex === undefined ? { runIndex } : {}),
    });
  }
}

/**
 * Deterministic heuristic training loop:
 * simulate → score → patch → validate → repeat until a stop condition.
 */
export async function runTrainingLoop(params: RunTrainingLoopParams): Promise<TrainingLoopResult> {
  const issues: TrainingIssue[] = [];
  const runs: TrainingRun[] = [];
  const config = params.config;
  const patchStrategy = params.patchStrategy ?? defaultInstructionPatchStrategy;
  const trainingStrategy = buildLoopStrategyMetadata(patchStrategy);
  const appliedInstructionPatches: InstructionPatch[] = [];

  const initialValidation = validateModuleScript(params.initialScript, params.robot);

  if (!initialValidation.ok) {
    appendIssues(
      issues,
      initialValidation.issues.map((issue) => ({
        code: issue.code,
        message: issue.message,
        ...(issue.path !== undefined ? { path: issue.path } : {}),
      })),
    );

    const session: TrainingSession = {
      sessionId: config.sessionId,
      config,
      status: "failed",
      runs,
      bestRun: null,
      issues,
    };

    return trainingLoopResultSchema.parse({
      session,
      initialScript: params.initialScript,
      bestScript: null,
      finalStatus: "failed",
      stopReason: "simulation_error",
      stopMessage: "Initial script failed DSL validation before training could start.",
      trainingStrategy,
      appliedInstructionPatches,
    });
  }

  let currentScript = params.initialScript;
  let stopReason: TrainingLoopStopReason = "max_runs_reached";
  let stopMessage = defaultStopMessage("max_runs_reached");

  for (let runIndex = 0; runIndex < config.maxRuns; runIndex += 1) {
    let simulationOutput;

    try {
      simulationOutput = await Promise.resolve(params.runSimulation(currentScript));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Simulation runner threw an error.";
      issues.push({
        code: "SIMULATION_RUNNER_ERROR",
        message,
        runIndex,
      });
      stopReason = "simulation_error";
      stopMessage = message;
      break;
    }

    const trainingRun = buildTrainingRun({
      runId: `${config.sessionId}-run-${runIndex}`,
      runIndex,
      scriptVersion: currentScript.version,
      script: currentScript,
      result: simulationOutput.result,
      targetDistanceMeters: config.targetDistanceMeters,
      toleranceMeters: config.toleranceMeters,
      reason: simulationOutput.reason ?? null,
      missionIntent: params.intent,
    });
    runs.push(trainingRun);

    if (config.stopOnSuccess && trainingRun.missionStatus === "success") {
      stopReason = "success";
      stopMessage = defaultStopMessage("success");
      break;
    }

    if (runIndex > 0) {
      const previousRun = runs[runIndex - 1]!;
      const errorImprovementMeters =
        previousRun.metrics.absoluteDistanceErrorMeters -
        trainingRun.metrics.absoluteDistanceErrorMeters;

      const bracketRecoveryPending = canAttemptBracketRecovery(
        runs,
        trainingRun,
        config.targetDistanceMeters,
      );
      const phaseRecoveryCanContinue =
        isReachPointMissionIntent(params.intent) && trainingRun.metrics.reachPoint !== undefined;

      if (
        !phaseRecoveryCanContinue &&
        !bracketRecoveryPending &&
        errorImprovementMeters < config.minImprovementMeters
      ) {
        stopReason = "no_improvement";
        stopMessage = formatNoImprovementStopMessage({
          latestRunErrorDeltaMeters: errorImprovementMeters,
          minImprovementMeters: config.minImprovementMeters,
        });
        break;
      }
    }

    if (runIndex === config.maxRuns - 1) {
      stopReason = "max_runs_reached";
      stopMessage = `Reached maxRuns limit (${config.maxRuns}).`;
      break;
    }

    const patchResult = await Promise.resolve(
      patchStrategy.proposePatch({
        script: currentScript,
        metrics: trainingRun.metrics,
        robot: params.robot,
        patchSequence: runIndex + 1,
        session: {
          sessionId: config.sessionId,
          sourceText: config.sourceText,
          intent: params.intent,
          initialScript: params.initialScript,
          latestRun: trainingRun,
          runs,
          appliedInstructionPatches,
          maxRuns: config.maxRuns,
        },
      }),
    );

    if (patchResult.status === "rejected") {
      stopReason = "patch_rejected";
      stopMessage = patchResult.patchReason;
      appendIssues(issues, patchResult.issues, runIndex);
      break;
    }

    if (patchResult.status === "no_patch") {
      stopReason = "no_improvement";
      stopMessage = patchResult.patchReason;
      break;
    }

    currentScript = patchResult.patchedScript;
    appliedInstructionPatches.push(patchResult.instructionPatch);
  }

  const bestRun = selectBestRun(runs);
  const bestScript = resolveBestScript(runs, bestRun);
  const finalStatus = stopReason === "simulation_error" ? "failed" : "completed";

  const session: TrainingSession = {
    sessionId: config.sessionId,
    config,
    status: finalStatus,
    runs,
    bestRun,
    issues,
  };

  return trainingLoopResultSchema.parse({
    session,
    initialScript: params.initialScript,
    bestScript,
    finalStatus,
    stopReason,
    stopMessage,
    trainingStrategy,
    appliedInstructionPatches,
  });
}
