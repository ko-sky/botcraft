import {
  LOCAL_AI_CONTROLLER_STRATEGY_ID,
  createMockLocalAiResetResult,
  createMockLocalAiTrainResult,
  createStatefulLocalAiControllerClient,
  type LocalAiControllerClient,
} from "@modubot/training";

import type { TrainingRunResponseData } from "../contracts/trainingApi.js";
import { EPIC091_FUNCTIONAL_ANCHOR } from "./epic091FunctionalAnchor.js";

export type TrainingRunSuccessBody = {
  ok: true;
  data: TrainingRunResponseData;
};

/** Repeats the observed unsafe AI scale — first patch lands at ~7.578 m, second is guard-rejected. */
export function createRepeatingUnsafeScaleClient(): LocalAiControllerClient {
  let suggestCall = 0;

  return {
    isAvailable: async () => true,
    suggest: async (context) => {
      suggestCall += 1;
      const scale =
        suggestCall === 1
          ? EPIC091_FUNCTIONAL_ANCHOR.observedAiScale
          : EPIC091_FUNCTIONAL_ANCHOR.observedAiScale + 0.001;
      const leftDuration = context.currentCandidate.script.commands[0]!.durationMs;
      const nextDuration = Math.round(leftDuration * scale);

      return {
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.7,
          rationale: "Repeated unsafe scale mock",
          changes: [
            {
              moduleId: "left_motor",
              commandIndex: 0,
              field: "durationMs",
              previousValue: leftDuration,
              nextValue: nextDuration,
              scaleFactor: scale,
            },
            {
              moduleId: "right_motor",
              commandIndex: 1,
              field: "durationMs",
              previousValue: leftDuration,
              nextValue: nextDuration,
              scaleFactor: scale,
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

export function createDirectSuccessLocalAiClient(): LocalAiControllerClient {
  return createStatefulLocalAiControllerClient();
}

export function resolveBestActualMeters(data: TrainingRunResponseData): number {
  const bestRun = data.bestRun;
  if (bestRun === null) {
    return data.initialActualDistanceMeters;
  }

  const bestRecord = data.runs.find((run) => run.runId === bestRun.runId);
  return bestRecord?.metrics.actualDistanceMeters ?? data.bestActualDistanceMeters;
}

export function hasRecoveryEvidence(data: TrainingRunResponseData): boolean {
  const patchSources = data.appliedInstructionPatches.map((patch) => patch.source);

  return (
    patchSources.includes("heuristic_optimizer") ||
    patchSources.includes("physical_bracket_recovery") ||
    (data.localAi.enabled &&
      data.localAi.available &&
      "safetyGuard" in data.localAi &&
      data.localAi.safetyGuard?.action === "fallback_to_heuristic")
  );
}

export function hasHonestLocalAiFailureEvidence(data: TrainingRunResponseData): boolean {
  if (data.bestRun?.missionStatus === "success") {
    return false;
  }

  const bestActual = resolveBestActualMeters(data);
  const guardRejected =
    data.localAi.enabled &&
    data.localAi.available &&
    "safetyGuard" in data.localAi &&
    data.localAi.safetyGuard?.action === "rejected";

  return (
    guardRejected &&
    bestActual >= EPIC091_FUNCTIONAL_ANCHOR.failedBestActualMeters - 0.05 &&
    bestActual <= EPIC091_FUNCTIONAL_ANCHOR.failedBestActualMeters + 0.05
  );
}
