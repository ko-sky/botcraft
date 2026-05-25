import type { ModuleScript } from "@modubot/dsl";

import { DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID } from "../patching/constants.js";
import { BRACKET_RECOVERY_STRATEGY_ID } from "../patching/bracketRecovery/constants.js";
import { REACH_POINT_PHASE_PATCH_STRATEGY_ID } from "../patching/reachPointPatchConstants.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../localAi/constants.js";
import type { BestRunSelection } from "../schemas/bestRunSelection.js";
import type { TrainingLoopResult } from "../schemas/loop.js";
import type { ModuleScriptPatchResult, ScriptPatch } from "../schemas/patch.js";
import type { TrainingRun } from "../schemas/run.js";
import type {
  BestKnownInstruction,
  InstructionCandidate,
  InstructionPatch,
  InstructionPatchChange,
  InstructionPatchSource,
  InstructionSessionView,
  InstructionValidationState,
  InstructionVersion,
  SimulationOutcomeRef,
} from "./schemas.js";
import {
  bestKnownInstructionSchema,
  instructionCandidateSchema,
  instructionPatchSchema,
  instructionSessionViewSchema,
  instructionVersionSchema,
  simulationOutcomeRefSchema,
} from "./schemas.js";

export function resolveInstructionPatchSource(strategyId: string): InstructionPatchSource {
  if (strategyId === DRIVE_DISTANCE_DURATION_PATCH_STRATEGY_ID) {
    return "heuristic_optimizer";
  }

  if (strategyId === LOCAL_AI_CONTROLLER_STRATEGY_ID) {
    return "ai_controller";
  }

  if (strategyId === BRACKET_RECOVERY_STRATEGY_ID) {
    return "physical_bracket_recovery";
  }

  if (strategyId === REACH_POINT_PHASE_PATCH_STRATEGY_ID) {
    return "phase_recovery";
  }

  return "heuristic_optimizer";
}

export function validationStateFromResult(ok: boolean): InstructionValidationState {
  return ok ? "validated" : "rejected";
}

/** Wrap a {@link ModuleScript} as an instruction candidate without copying command data. */
export function toInstructionCandidate(
  script: ModuleScript,
  params: {
    validationState?: InstructionValidationState;
    versionLabel?: string;
  } = {},
): InstructionCandidate {
  return instructionCandidateSchema.parse({
    script,
    versionLabel: params.versionLabel ?? script.version,
    validationState: params.validationState ?? "validated",
  });
}

/** Extract executable DSL artifact from a candidate (identity for MVP). */
export function candidateToModuleScript(candidate: InstructionCandidate): ModuleScript {
  return candidate.script;
}

export function toInstructionPatchChange(patch: ScriptPatch): InstructionPatchChange {
  return {
    moduleId: patch.moduleId,
    field: patch.axis,
    previousValue: patch.previousValue,
    nextValue: patch.nextValue,
    ...(patch.commandIndex !== undefined ? { commandIndex: patch.commandIndex } : {}),
    ...(patch.scaleFactor !== undefined ? { scaleFactor: patch.scaleFactor } : {}),
  };
}

/** Map EPIC-07 patch result to instruction-oriented patch (rationale = patchReason). */
export function toInstructionPatchFromModuleScriptPatchResult(
  result: ModuleScriptPatchResult,
  source?: InstructionPatchSource,
): InstructionPatch {
  return instructionPatchSchema.parse({
    source: source ?? resolveInstructionPatchSource(result.strategyId),
    strategyId: result.strategyId,
    status: result.status,
    validationState: validationStateFromResult(result.validationResult.ok),
    rationale: result.patchReason,
    changes: result.patches.map(toInstructionPatchChange),
    ...(result.instructionPatch.phaseEvidence !== undefined
      ? { phaseEvidence: result.instructionPatch.phaseEvidence }
      : {}),
  });
}

export function toSimulationOutcomeRef(run: TrainingRun): SimulationOutcomeRef {
  return simulationOutcomeRefSchema.parse({
    runId: run.runId,
    runIndex: run.runIndex,
    missionStatus: run.missionStatus,
    actualDistanceMeters: run.metrics.actualDistanceMeters,
    errorMeters: run.metrics.errorMeters,
    absoluteDistanceErrorMeters: run.metrics.absoluteDistanceErrorMeters,
  });
}

export function toInstructionVersionFromTrainingRun(run: TrainingRun): InstructionVersion {
  return instructionVersionSchema.parse({
    versionId: run.runId,
    versionLabel: run.scriptVersion,
    runIndex: run.runIndex,
    candidate: toInstructionCandidate(run.script, {
      versionLabel: run.scriptVersion,
      validationState: "validated",
    }),
    simulationOutcome: toSimulationOutcomeRef(run),
    score: run.score,
  });
}

/**
 * Map `bestScript` + `bestRun` to best-known instruction.
 * Returns null when no best run was selected (same as nullable `bestScript`).
 */
export function toBestKnownInstruction(
  bestScript: ModuleScript | null,
  bestRun: BestRunSelection | null,
  runs: readonly TrainingRun[],
): BestKnownInstruction | null {
  if (bestScript === null || bestRun === null) {
    return null;
  }

  const runRecord = runs.find((run) => run.runId === bestRun.runId);

  if (runRecord === undefined) {
    return null;
  }

  return bestKnownInstructionSchema.parse({
    candidate: toInstructionCandidate(bestScript, {
      versionLabel: bestRun.scriptVersion,
      validationState: "validated",
    }),
    selectedRunId: bestRun.runId,
    runIndex: bestRun.runIndex,
    selectionReason: bestRun.selectionReason,
    simulationOutcome: toSimulationOutcomeRef(runRecord),
  });
}

/** Best-known executable script — identical to legacy `bestScript` field semantics. */
export function bestKnownToModuleScript(
  bestKnown: BestKnownInstruction | null,
): ModuleScript | null {
  return bestKnown === null ? null : candidateToModuleScript(bestKnown.candidate);
}

/**
 * Build instruction-oriented session view from an existing loop result.
 * Does not alter {@link TrainingLoopResult}; safe for API Stream E as optional field.
 */
export function buildInstructionSessionView(
  loopResult: TrainingLoopResult,
): InstructionSessionView {
  const { session, initialScript, bestScript } = loopResult;
  const runs = session.runs;

  return instructionSessionViewSchema.parse({
    initialCandidate: toInstructionCandidate(initialScript, {
      versionLabel: initialScript.version,
      validationState: "validated",
    }),
    versions: runs.map(toInstructionVersionFromTrainingRun),
    bestKnown: toBestKnownInstruction(bestScript, session.bestRun, runs),
  });
}
