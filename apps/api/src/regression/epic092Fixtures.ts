import {
  LOCAL_AI_CONTROLLER_STRATEGY_ID,
  createMockLocalAiResetResult,
  createMockLocalAiTrainResult,
  type LocalAiControllerClient,
} from "@modubot/training";

/**
 * Proposes a physically unsafe scale for long drive missions so the guard
 * rejects AI and falls back to the heuristic optimizer (which re-segments).
 */
export function createDrive100mUnsafeAiClient(): LocalAiControllerClient {
  return {
    isAvailable: async () => true,
    suggest: async (context) => {
      const actual = context.latestRun.metrics.actualDistanceMeters;
      const target = context.mission.distanceMeters;
      const expectedScale = target / Math.max(actual, 0.001);
      const unsafeScale = expectedScale * 2;
      const leftDuration = context.currentCandidate.script.commands[0]!.durationMs;
      const nextDuration = Math.round(leftDuration * unsafeScale);

      return {
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.7,
          rationale: "Unsafe long-distance scale mock for guard + heuristic fallback",
          changes: [
            {
              moduleId: "left_motor",
              commandIndex: 0,
              field: "durationMs",
              previousValue: leftDuration,
              nextValue: nextDuration,
              scaleFactor: unsafeScale,
            },
            {
              moduleId: "right_motor",
              commandIndex: 1,
              field: "durationMs",
              previousValue: leftDuration,
              nextValue: nextDuration,
              scaleFactor: unsafeScale,
            },
          ],
        },
      };
    },
    train: async () => createMockLocalAiTrainResult({ experienceCount: 1, updateApplied: true }),
    getMetadata: async () => ({
      version: "0.1.0-test",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: 0,
      policyVersion: 0,
    }),
    resetLearning: async () => createMockLocalAiResetResult(),
  };
}
