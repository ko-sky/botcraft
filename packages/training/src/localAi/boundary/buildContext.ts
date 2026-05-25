import type { MissionIntent, RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

import { buildInstructionSessionView } from "../../instruction/adapters.js";
import { toInstructionCandidate } from "../../instruction/adapters.js";
import type { TrainingLoopResult } from "../../schemas/loop.js";
import type { TrainingRun } from "../../schemas/run.js";
import { LOCAL_AI_DEFAULT_POLICY_HEAD_ID } from "../constants.js";
import { buildModuleCapabilityRefs } from "./validateProposal.js";
import type { LocalAiControllerContext, LocalAiPolicyHeadId } from "./schemas.js";
import { localAiControllerContextSchema } from "./schemas.js";
import { toLocalAiControllerMissionIntent } from "./toLocalAiControllerMissionIntent.js";

export type BuildLocalAiControllerContextParams = {
  sessionId: string;
  sourceText: string;
  robot: RobotDefinition;
  mission: MissionIntent;
  currentScript: ModuleScript;
  loopResult: Pick<
    TrainingLoopResult,
    "session" | "initialScript" | "bestScript" | "appliedInstructionPatches"
  >;
  latestRun: TrainingRun;
  patchSequence?: number;
  activePolicyHead?: LocalAiPolicyHeadId;
};

/**
 * Assemble trusted controller input from an in-progress training session.
 * Called by the backend — the AI service never constructs this from raw runtime.
 */
export function buildLocalAiControllerContext(
  params: BuildLocalAiControllerContextParams,
): LocalAiControllerContext {
  const loopResultForView: TrainingLoopResult = {
    session: params.loopResult.session,
    initialScript: params.loopResult.initialScript,
    bestScript: params.loopResult.bestScript,
    finalStatus: params.loopResult.session.status,
    stopReason: "max_runs_reached",
    stopMessage: "context snapshot",
    trainingStrategy: {
      strategyId: "context_snapshot",
      patchSource: "ai_controller",
      description: "Context snapshot for local AI controller",
    },
    appliedInstructionPatches: params.loopResult.appliedInstructionPatches,
  };

  return localAiControllerContextSchema.parse({
    sessionId: params.sessionId,
    sourceText: params.sourceText,
    robot: params.robot,
    mission: toLocalAiControllerMissionIntent(params.mission),
    currentCandidate: toInstructionCandidate(params.currentScript, {
      versionLabel: params.currentScript.version,
      validationState: "validated",
    }),
    instructionSession: buildInstructionSessionView(loopResultForView),
    appliedPatches: params.loopResult.appliedInstructionPatches,
    latestRun: {
      runId: params.latestRun.runId,
      runIndex: params.latestRun.runIndex,
      metrics: params.latestRun.metrics,
      score: params.latestRun.score,
      telemetrySummary: params.latestRun.telemetrySummary,
    },
    patchSequence: params.patchSequence ?? params.loopResult.appliedInstructionPatches.length,
    activePolicyHead: params.activePolicyHead ?? LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
    moduleCapabilities: buildModuleCapabilityRefs(params.robot),
  });
}
