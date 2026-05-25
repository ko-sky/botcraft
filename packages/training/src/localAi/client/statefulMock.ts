import type { LocalAiControllerContext } from "../boundary/schemas.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../constants.js";
import { buildCheckpointId } from "../learning/evidenceSchemas.js";
import { createMockLocalAiTrainResult, createMockLocalAiResetResult } from "./testFixtures.js";
import type {
  LocalAiControllerClient,
  LocalAiControllerMetadata,
  LocalAiTrainUpdateExperience,
  LocalAiTrainUpdateResult,
} from "./types.js";

export type StatefulLocalAiControllerState = {
  policyVersion: number;
  trainingSteps: number;
  updateCount: number;
  totalExperienceCount: number;
  lastRewardMean: number | null;
  lastLossValue: number | null;
  /** Scale factor applied in suggest proposals — drifts after each train update. */
  suggestScale: number;
  baselineSuggestScale: number;
};

export type StatefulLocalAiControllerClient = LocalAiControllerClient & {
  state: StatefulLocalAiControllerState;
  reset(): void;
};

const DEFAULT_SUGGEST_SCALE = 3.531;

function buildSuggestProposal(context: LocalAiControllerContext, scaleFactor: number) {
  const changes = context.currentCandidate.script.commands.flatMap((command, commandIndex) => {
    if (command.op !== "ROTATE") {
      return [];
    }

    const nextValue = Math.round(command.durationMs * scaleFactor);

    return [
      {
        moduleId: command.moduleId,
        commandIndex,
        field: "durationMs" as const,
        previousValue: command.durationMs,
        nextValue,
        scaleFactor,
      },
    ];
  });

  return {
    proposal: {
      outcome: "proposal" as const,
      policyHeadId: "motor_duration_v1" as const,
      patchSource: "ai_controller" as const,
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      confidence: 0.75,
      rationale: "Stateful mock duration scale after undershoot",
      changes,
    },
  };
}

function averageReward(experiences: LocalAiTrainUpdateExperience[]): number {
  if (experiences.length === 0) {
    return 0;
  }

  return experiences.reduce((sum, row) => sum + row.reward, 0) / experiences.length;
}

/**
 * Stateful controller mock for multi-session learning tests.
 * Policy version and checkpoint advance on each successful /train call.
 */
export function createStatefulLocalAiControllerClient(options?: {
  initialPolicyVersion?: number;
  suggestScale?: number;
}): StatefulLocalAiControllerClient {
  const initialScale = options?.suggestScale ?? DEFAULT_SUGGEST_SCALE;

  const state: StatefulLocalAiControllerState = {
    policyVersion: options?.initialPolicyVersion ?? 0,
    trainingSteps: 0,
    updateCount: 0,
    totalExperienceCount: 0,
    lastRewardMean: null,
    lastLossValue: null,
    suggestScale: initialScale,
    baselineSuggestScale: initialScale,
  };

  function metadata(): LocalAiControllerMetadata {
    return {
      version: "0.1.0-stateful-mock",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: state.trainingSteps,
      policyVersion: state.policyVersion,
      checkpointId: buildCheckpointId(state.policyVersion),
      activePolicyHeadId: "motor_duration_v1",
      updateCount: state.updateCount,
      totalExperienceCount: state.totalExperienceCount,
      ...(state.lastRewardMean !== null ? { lastRewardMean: state.lastRewardMean } : {}),
      checkpointLoaded: state.policyVersion > 0,
    };
  }

  function reset(): void {
    state.policyVersion = options?.initialPolicyVersion ?? 0;
    state.trainingSteps = 0;
    state.updateCount = 0;
    state.totalExperienceCount = 0;
    state.lastRewardMean = null;
    state.lastLossValue = null;
    state.suggestScale = initialScale;
  }

  const client: StatefulLocalAiControllerClient = {
    state,
    reset,
    isAvailable: async () => true,
    getMetadata: async () => metadata(),
    suggest: async (context) => {
      const payload = buildSuggestProposal(context, state.suggestScale);

      return {
        ...payload,
        policyVersionUsed: state.policyVersion,
        checkpointIdUsed: buildCheckpointId(state.policyVersion),
      };
    },
    train: async (experiences) => {
      const policyVersionBefore = state.policyVersion;
      const checkpointIdBefore = buildCheckpointId(policyVersionBefore);
      const rewardMean = averageReward(experiences);

      if (experiences.length === 0) {
        return createMockLocalAiTrainResult({
          status: "skipped",
          updateApplied: false,
          weightsUpdated: false,
          experienceCount: 0,
          policyVersion: policyVersionBefore,
          policyVersionBefore,
          policyVersionAfter: policyVersionBefore,
          checkpointIdBefore,
          checkpointIdAfter: checkpointIdBefore,
          rewardMean: 0,
          skippedReason: "no_experiences",
        });
      }

      state.totalExperienceCount += experiences.length;
      state.lastRewardMean = rewardMean;
      state.lastLossValue = 0.015;
      state.updateCount += 1;
      state.trainingSteps += 1;
      state.policyVersion += 1;
      state.suggestScale = state.baselineSuggestScale + state.updateCount * 0.01;

      const policyVersionAfter = state.policyVersion;
      const checkpointIdAfter = buildCheckpointId(policyVersionAfter);

      const result: LocalAiTrainUpdateResult = createMockLocalAiTrainResult({
        status: "accepted_stub",
        updateApplied: true,
        weightsUpdated: true,
        experienceCount: experiences.length,
        policyVersion: policyVersionAfter,
        trainingSteps: state.trainingSteps,
        policyVersionBefore,
        policyVersionAfter,
        checkpointIdBefore,
        checkpointIdAfter,
        rewardMean,
        lossValue: state.lastLossValue,
      });

      return result;
    },
    resetLearning: async () => {
      const beforeVersion = state.policyVersion;
      reset();

      return createMockLocalAiResetResult({
        message: `Policy reset to baseline (was v${beforeVersion}, now v${state.policyVersion}).`,
        policyVersion: state.policyVersion,
        checkpointId: buildCheckpointId(state.policyVersion),
        updateCount: state.updateCount,
        trainingSteps: state.trainingSteps,
        totalExperienceCount: state.totalExperienceCount,
      });
    },
  };

  return client;
}

/** Sum absolute duration deltas from a controller suggest response. */
export function extractSuggestChangeMagnitude(raw: unknown): number | undefined {
  if (raw === null || typeof raw !== "object") {
    return undefined;
  }

  const proposal =
    "proposal" in raw
      ? (raw as { proposal: { changes?: Array<{ previousValue?: number; nextValue?: number }> } })
          .proposal
      : (raw as { changes?: Array<{ previousValue?: number; nextValue?: number }> });

  const changes = proposal.changes;

  if (!Array.isArray(changes) || changes.length === 0) {
    return undefined;
  }

  return changes.reduce((total, change) => {
    if (typeof change.previousValue !== "number" || typeof change.nextValue !== "number") {
      return total;
    }

    return total + Math.abs(change.nextValue - change.previousValue);
  }, 0);
}
