/**
 * EPIC-08 Stream H — frozen safety invariants after local_ai integration.
 * Update only when safety contracts intentionally change.
 */
export const EPIC08_SAFETY_INVARIANTS = {
  defaultTrainingStrategy: "heuristic",
  optionalTrainingStrategy: "local_ai",
  heuristicPatchStrategyId: "drive_distance_duration_v1",
  heuristicPatchSource: "heuristic_optimizer",
  localAiDisabledPlaceholder: {
    enabled: false,
    available: false,
    reason: "not_implemented",
  },
  forbiddenWebExecutionImports: [
    "@modubot/training",
    "@modubot/sim",
    "@modubot/compiler",
    "@modubot/dsl",
  ] as const,
} as const;
