import type { RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

import type { InstructionPatchSource } from "../../schemas/instructionPatchView.js";
import type { TrainingMetrics } from "../../schemas/metrics.js";
import type { ModuleScriptPatchResult } from "../../schemas/patch.js";

/** Context for a single patch proposal after a completed training run. */
export type InstructionPatchStrategyContext = {
  script: ModuleScript;
  metrics: TrainingMetrics;
  robot: RobotDefinition;
  patchSequence?: number;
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
  proposePatch(context: InstructionPatchStrategyContext): ModuleScriptPatchResult;
};
