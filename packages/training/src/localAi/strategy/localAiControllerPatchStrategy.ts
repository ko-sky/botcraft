import type { MissionIntent, ValidationIssue } from "@modubot/domain";
import { computeReachPointPlan, isReachPointMissionIntent } from "@modubot/domain";
import { validateModuleScript } from "@modubot/dsl";

import { buildModuleScriptPatchResult } from "../../patching/buildPatchResult.js";
import type { TrainingIssue } from "../../schemas/issues.js";
import type { ModuleScriptPatchResult } from "../../schemas/patch.js";
import type {
  InstructionPatchStrategy,
  InstructionPatchStrategyContext,
} from "../../patching/strategy/types.js";
import { applyInstructionPatchChanges } from "../applyInstructionPatchChanges.js";
import { buildLocalAiControllerContext } from "../boundary/buildContext.js";
import { validateLocalAiControllerProposal } from "../boundary/validateProposal.js";
import type { LocalAiControllerProposal } from "../boundary/schemas.js";
import type { LocalAiControllerClient } from "../client/types.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../constants.js";
import { proposeDriveDistanceDurationPatch } from "../../patching/strategy/driveDistanceDurationPatchStrategy.js";
import { proposeReachPointPhasePatch } from "../../patching/strategy/reachPointPhasePatchStrategy.js";
import {
  buildUnsafePhysicalScaleGuardEvidence,
  evaluatePhysicalScaleGuard,
  type LocalAiSafetyGuardEvidence,
} from "../safety/physicalScaleGuard.js";
import { LOCAL_AI_PHYSICAL_GUARD_REJECTED_CODE } from "../safety/physicalScaleGuardConstants.js";
import {
  canAttemptBracketRecovery,
  proposeBracketRecoveryPatch,
} from "../../patching/bracketRecovery/index.js";

const PATCH_REJECTED_REASON = "Patch rejected: resulting script failed DSL validation.";
const MISSING_SESSION_REASON =
  "Local AI patch strategy requires training session context from the loop.";

function resolveIntentTargetDistance(intent: MissionIntent): number {
  if (isReachPointMissionIntent(intent)) {
    return computeReachPointPlan(intent).driveDistanceMeters;
  }

  return intent.distanceMeters;
}

function mapValidationIssues(issues: ValidationIssue[]): TrainingIssue[] {
  return issues.map((issue) => ({
    code: issue.code,
    message: issue.message,
    ...(issue.path !== undefined ? { path: issue.path } : {}),
  }));
}

function extractProposalPayload(raw: unknown): unknown {
  if (raw !== null && typeof raw === "object" && "proposal" in raw) {
    return (raw as { proposal: unknown }).proposal;
  }

  return raw;
}

export type LocalAiPhysicalGuardOptions = {
  fallbackToHeuristic: boolean;
  /** Collects guard events for API evidence (last event wins in handler). */
  safetyGuardEvents?: LocalAiSafetyGuardEvidence[];
};

function extractAiScaleFactor(proposal: LocalAiControllerProposal): number | undefined {
  return proposal.changes.find((change) => change.scaleFactor !== undefined)?.scaleFactor;
}

function recordSafetyGuard(
  events: LocalAiSafetyGuardEvidence[] | undefined,
  evidence: LocalAiSafetyGuardEvidence,
): void {
  events?.push(evidence);
}

function resolveHeuristicFallbackPatch(
  context: InstructionPatchStrategyContext,
  intent: MissionIntent,
): ModuleScriptPatchResult {
  if (isReachPointMissionIntent(intent)) {
    return proposeReachPointPhasePatch(context, { patchSource: "phase_recovery" });
  }

  return proposeDriveDistanceDurationPatch(context);
}

export function createLocalAiControllerPatchStrategy(deps: {
  client: LocalAiControllerClient;
  physicalGuard?: LocalAiPhysicalGuardOptions;
  /** When true, controller /suggest is called with inferenceOnly (EPIC-10 Run path). */
  inferenceOnly?: boolean;
}): InstructionPatchStrategy {
  return {
    strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
    patchSource: "ai_controller",
    description: "Local AI controller — bounded instruction patches (EPIC-08)",
    async proposePatch(context: InstructionPatchStrategyContext): Promise<ModuleScriptPatchResult> {
      const session = context.session;

      if (session === undefined) {
        return buildModuleScriptPatchResult({
          status: "rejected",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          patchSource: "ai_controller",
          originalScript: context.script,
          patchedScript: context.script,
          patches: [],
          patchReason: MISSING_SESSION_REASON,
          validationResult: {
            ok: false,
            issues: [{ code: "LOCAL_AI_MISSING_SESSION", message: MISSING_SESSION_REASON }],
          },
        });
      }

      if (
        !isReachPointMissionIntent(session.intent) &&
        canAttemptBracketRecovery(
          session.runs,
          session.latestRun,
          resolveIntentTargetDistance(session.intent),
        )
      ) {
        const recoveryPatch = proposeBracketRecoveryPatch({
          script: context.script,
          robot: context.robot,
          runs: session.runs,
          targetDistanceMeters: resolveIntentTargetDistance(session.intent),
          ...(context.patchSequence !== undefined ? { patchSequence: context.patchSequence } : {}),
        });

        if (recoveryPatch !== null && recoveryPatch.status === "patched") {
          return recoveryPatch;
        }
      }

      const originalValidation = validateModuleScript(context.script, context.robot);

      if (!originalValidation.ok) {
        return buildModuleScriptPatchResult({
          status: "rejected",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          patchSource: "ai_controller",
          originalScript: context.script,
          patchedScript: context.script,
          patches: [],
          patchReason: PATCH_REJECTED_REASON,
          validationResult: originalValidation,
          issues: mapValidationIssues(originalValidation.issues),
        });
      }

      const controllerContext = buildLocalAiControllerContext({
        sessionId: session.sessionId,
        sourceText: session.sourceText,
        robot: context.robot,
        mission: session.intent,
        currentScript: context.script,
        loopResult: {
          session: {
            sessionId: session.sessionId,
            config: {
              sessionId: session.sessionId,
              robotId: context.robot.robotId,
              sourceText: session.sourceText,
              targetDistanceMeters: resolveIntentTargetDistance(session.intent),
              toleranceMeters: session.intent.toleranceMeters,
              maxRuns: session.maxRuns,
              stopOnSuccess: true,
              minImprovementMeters: 0.01,
            },
            status: "running",
            runs: [...session.runs],
            bestRun: null,
            issues: [],
          },
          initialScript: session.initialScript,
          bestScript: null,
          appliedInstructionPatches: [...session.appliedInstructionPatches],
        },
        latestRun: session.latestRun,
        patchSequence: context.patchSequence ?? session.appliedInstructionPatches.length,
      });

      let rawResponse: unknown;

      try {
        rawResponse = await deps.client.suggest(
          controllerContext,
          session.sessionId,
          deps.inferenceOnly === true ? { inferenceOnly: true } : undefined,
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Local AI controller suggest request failed.";

        return buildModuleScriptPatchResult({
          status: "rejected",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          patchSource: "ai_controller",
          originalScript: context.script,
          patchedScript: context.script,
          patches: [],
          patchReason: message,
          validationResult: {
            ok: false,
            issues: [{ code: "LOCAL_AI_CONTROLLER_ERROR", message }],
          },
          issues: [{ code: "LOCAL_AI_CONTROLLER_ERROR", message }],
        });
      }

      const validation = validateLocalAiControllerProposal({
        context: controllerContext,
        rawProposal: extractProposalPayload(rawResponse),
      });

      if (!validation.accepted) {
        return buildModuleScriptPatchResult({
          status: "rejected",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          patchSource: "ai_controller",
          originalScript: context.script,
          patchedScript: context.script,
          patches: [],
          patchReason: validation.message,
          validationResult: {
            ok: false,
            issues: [{ code: validation.code, message: validation.message }],
          },
          issues: [
            {
              code: validation.code,
              message: validation.message,
            },
          ],
        });
      }

      const proposal = validation.proposal;

      if (proposal.outcome === "no_proposal") {
        if (isReachPointMissionIntent(session.intent)) {
          const phasePatch = proposeReachPointPhasePatch(context, {
            patchSource: "phase_recovery",
          });

          if (phasePatch.status === "patched" || phasePatch.status === "no_patch") {
            return phasePatch;
          }
        }

        return buildModuleScriptPatchResult({
          status: "no_patch",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          patchSource: "ai_controller",
          originalScript: context.script,
          patchedScript: context.script,
          patches: [],
          patchReason: proposal.rationale,
          validationResult: { ok: true },
        });
      }

      if (proposal.outcome === "error") {
        return buildModuleScriptPatchResult({
          status: "rejected",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          patchSource: "ai_controller",
          originalScript: context.script,
          patchedScript: context.script,
          patches: [],
          patchReason: proposal.rationale,
          validationResult: {
            ok: false,
            issues: [{ code: "LOCAL_AI_PROPOSAL_ERROR", message: proposal.rationale }],
          },
          issues: [{ code: "LOCAL_AI_PROPOSAL_ERROR", message: proposal.rationale }],
        });
      }

      if (isReachPointMissionIntent(session.intent)) {
        const phasePatch = proposeReachPointPhasePatch(context, {
          patchSource: "phase_recovery",
        });

        if (phasePatch.status === "patched" || phasePatch.status === "no_patch") {
          return {
            ...phasePatch,
            patchReason: `Rejected full-script AI proposal for phase-locked 2D recovery. ${phasePatch.patchReason}`,
            instructionPatch: {
              ...phasePatch.instructionPatch,
              rationale: `Rejected full-script AI proposal for phase-locked 2D recovery. ${phasePatch.instructionPatch.rationale}`,
            },
          };
        }

        return phasePatch;
      }

      const aiScaleFactor = extractAiScaleFactor(proposal);

      if (aiScaleFactor !== undefined && deps.physicalGuard !== undefined) {
        const guard = evaluatePhysicalScaleGuard({
          aiScale: aiScaleFactor,
          metrics: session.latestRun.metrics,
          policyHeadId: proposal.policyHeadId,
          missionType: session.intent.type,
        });

        if (guard.applies && !guard.safe && guard.expectedScale !== null) {
          const guardEvidence = buildUnsafePhysicalScaleGuardEvidence({
            aiScale: guard.aiScale,
            expectedScale: guard.expectedScale,
            action: deps.physicalGuard.fallbackToHeuristic ? "fallback_to_heuristic" : "rejected",
          });
          recordSafetyGuard(deps.physicalGuard.safetyGuardEvents, guardEvidence);

          if (deps.physicalGuard.fallbackToHeuristic === true) {
            const fallbackResult = resolveHeuristicFallbackPatch(context, session.intent);
            return {
              ...fallbackResult,
              patchReason: `Local AI physical guard: unsafe scale ${guard.aiScale.toFixed(3)} vs expected ${guard.expectedScale.toFixed(3)} — internal recovery applied. ${fallbackResult.patchReason}`,
            };
          }

          const rejectMessage = "local_ai_physical_guard_rejected";
          return buildModuleScriptPatchResult({
            status: "rejected",
            strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
            patchSource: "ai_controller",
            originalScript: context.script,
            patchedScript: context.script,
            patches: [],
            patchReason: rejectMessage,
            validationResult: {
              ok: false,
              issues: [
                {
                  code: LOCAL_AI_PHYSICAL_GUARD_REJECTED_CODE,
                  message: rejectMessage,
                },
              ],
            },
            issues: [
              {
                code: LOCAL_AI_PHYSICAL_GUARD_REJECTED_CODE,
                message: rejectMessage,
              },
            ],
          });
        }
      }

      const suffix = context.patchSequence !== undefined ? `_p${context.patchSequence}` : undefined;
      const { patchedScript, patches } = applyInstructionPatchChanges({
        script: context.script,
        changes: proposal.changes,
        ...(suffix !== undefined ? { scriptIdSuffix: suffix, versionSuffix: suffix } : {}),
      });

      const patchedValidation = validateModuleScript(patchedScript, context.robot);

      if (!patchedValidation.ok) {
        return buildModuleScriptPatchResult({
          status: "rejected",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          patchSource: "ai_controller",
          originalScript: context.script,
          patchedScript,
          patches,
          patchReason: PATCH_REJECTED_REASON,
          validationResult: patchedValidation,
          issues: mapValidationIssues(patchedValidation.issues),
        });
      }

      const scaleFactor = proposal.changes.find(
        (change) => change.scaleFactor !== undefined,
      )?.scaleFactor;

      return buildModuleScriptPatchResult({
        status: "patched",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        patchSource: "ai_controller",
        originalScript: context.script,
        patchedScript,
        patches,
        patchReason: proposal.rationale,
        validationResult: patchedValidation,
        ...(scaleFactor !== undefined ? { durationScaleFactor: scaleFactor } : {}),
      });
    },
  };
}
