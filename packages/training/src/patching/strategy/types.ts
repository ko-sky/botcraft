import type { DriveDistanceMissionIntent, RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

import type {
  InstructionPatch,
  InstructionPatchSource,
} from "../../schemas/instructionPatchView.js";
import type { TrainingMetrics } from "../../schemas/metrics.js";
import type { ModuleScriptPatchResult } from "../../schemas/patch.js";
import type { TrainingRun } from "../../schemas/run.js";

/** Live session snapshot passed to strategies that need full training context (EPIC-08). */
export type InstructionPatchStrategySessionContext = {
  sessionId: string;
  sourceText: string;
  intent: DriveDistanceMissionIntent;
  initialScript: ModuleScript;
  latestRun: TrainingRun;
  runs: readonly TrainingRun[];
  appliedInstructionPatches: readonly InstructionPatch[];
  maxRuns: number;
};

/** Context for a single patch proposal after a completed training run. */
export type InstructionPatchStrategyContext = {
  script: ModuleScript;
  metrics: TrainingMetrics;
  robot: RobotDefinition;
  patchSequence?: number;
  /** Present when the training loop can supply session state (local AI controller). */
  session?: InstructionPatchStrategySessionContext;
};

/**
 * Pluggable instruction patch strategy (Stream D).
 * Default implementation: drive-distance motor duration heuristic (EPIC-07).
 */
export type InstructionPatchStrategy = {
  readonly strategyId: string;
  readonly patchSource: InstructionPatchSource;
  /** Human-readable strategy label for API and UI (Stream E). */
  readonly description: string;
  proposePatch(
    context: InstructionPatchStrategyContext,
  ): ModuleScriptPatchResult | Promise<ModuleScriptPatchResult>;
};
