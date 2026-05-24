import type { RobotDefinition } from "@modubot/domain";
import type { ModuleScript } from "@modubot/dsl";

import { PATCH_MIN_DURATION_MS } from "../../patching/constants.js";
import { LOCAL_AI_FORBIDDEN_PROPOSAL_KEYS } from "../constants.js";
import type {
  LocalAiControllerContext,
  LocalAiControllerProposal,
  LocalAiModuleCapabilityRef,
  LocalAiProposalRejection,
  LocalAiProposalRejectionCode,
  LocalAiProposalValidationResult,
} from "./schemas.js";
import { localAiControllerProposalSchema, localAiProposalRejectionSchema } from "./schemas.js";

function reject(
  code: LocalAiProposalRejectionCode,
  message: string,
  details?: string[],
): LocalAiProposalRejection {
  return localAiProposalRejectionSchema.parse({
    accepted: false,
    code,
    message,
    ...(details !== undefined && details.length > 0 ? { details } : {}),
  });
}

function findMotorModule(
  robot: RobotDefinition,
  moduleId: string,
): Extract<RobotDefinition["modules"][number], { type: "motor" }> | undefined {
  const module = robot.modules.find((entry) => entry.moduleId === moduleId);
  return module?.type === "motor" ? module : undefined;
}

function resolvePatchableFields(module: RobotDefinition["modules"][number]): string[] {
  switch (module.type) {
    case "motor":
      return ["durationMs", "speed"];
    case "battery":
    case "chassis":
      return [];
    default:
      return [];
  }
}

/** Derive module capability refs from robot definition for controller context. */
export function buildModuleCapabilityRefs(robot: RobotDefinition): LocalAiModuleCapabilityRef[] {
  return robot.modules
    .map((module) => ({
      moduleId: module.moduleId,
      moduleType: module.type,
      patchableFields: resolvePatchableFields(module),
    }))
    .filter((entry) => entry.patchableFields.length > 0);
}

function findRotateCommand(script: ModuleScript, moduleId: string, commandIndex?: number) {
  if (commandIndex !== undefined) {
    const command = script.commands[commandIndex];
    if (command?.moduleId === moduleId && command.op === "ROTATE") {
      return command;
    }
    return undefined;
  }

  return script.commands.find(
    (command) => command.moduleId === moduleId && command.op === "ROTATE",
  );
}

function validateChangeAgainstScript(params: {
  script: ModuleScript;
  robot: RobotDefinition;
  moduleCapabilities: LocalAiModuleCapabilityRef[];
  change: LocalAiControllerProposal["changes"][number];
}): LocalAiProposalRejection | null {
  const capability = params.moduleCapabilities.find(
    (entry) => entry.moduleId === params.change.moduleId,
  );

  if (capability === undefined) {
    return reject(
      "unknown_module",
      `Proposal references unknown or non-patchable module "${params.change.moduleId}".`,
    );
  }

  if (!capability.patchableFields.includes(params.change.field)) {
    return reject(
      "field_not_allowed_for_module",
      `Field "${params.change.field}" is not patchable on module "${params.change.moduleId}" (${capability.moduleType}).`,
      [`Allowed fields: ${capability.patchableFields.join(", ")}`],
    );
  }

  const command = findRotateCommand(
    params.script,
    params.change.moduleId,
    params.change.commandIndex,
  );

  if (command === undefined) {
    return reject(
      "no_matching_command",
      `No ROTATE command found for module "${params.change.moduleId}" in the current candidate.`,
    );
  }

  const currentValue = params.change.field === "durationMs" ? command.durationMs : command.speed;

  if (currentValue !== params.change.previousValue) {
    return reject(
      "previous_value_mismatch",
      `Previous value mismatch for ${params.change.moduleId}.${params.change.field}: proposal has ${params.change.previousValue}, candidate has ${currentValue}.`,
    );
  }

  if (params.change.field === "durationMs") {
    if (params.change.nextValue < PATCH_MIN_DURATION_MS) {
      return reject(
        "value_out_of_bounds",
        `durationMs must be >= ${PATCH_MIN_DURATION_MS} on module "${params.change.moduleId}".`,
      );
    }
  }

  if (params.change.field === "speed") {
    const motor = findMotorModule(params.robot, params.change.moduleId);
    if (motor !== undefined && params.change.nextValue > motor.maxSpeed) {
      return reject(
        "value_out_of_bounds",
        `speed ${params.change.nextValue} exceeds maxSpeed ${motor.maxSpeed} for module "${params.change.moduleId}".`,
      );
    }
    if (params.change.nextValue <= 0) {
      return reject(
        "value_out_of_bounds",
        `speed must be positive on module "${params.change.moduleId}".`,
      );
    }
  }

  return null;
}

/**
 * Validate untrusted AI controller output against session context and robot capabilities.
 * Does not apply patches or run DSL validation — that remains backend-owned (Stream B+).
 */
export function validateLocalAiControllerProposal(params: {
  context: LocalAiControllerContext;
  rawProposal: unknown;
}): LocalAiProposalValidationResult {
  if (params.rawProposal !== null && typeof params.rawProposal === "object") {
    for (const key of LOCAL_AI_FORBIDDEN_PROPOSAL_KEYS) {
      if (key in params.rawProposal) {
        return reject(
          "forbidden_field",
          `Proposal must not contain executable artifact field "${key}".`,
        );
      }
    }
  }

  let proposal: LocalAiControllerProposal;

  try {
    proposal = localAiControllerProposalSchema.parse(params.rawProposal);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid proposal schema.";
    return reject("schema_invalid", message);
  }

  if (proposal.patchSource !== "ai_controller") {
    return reject("patch_source_mismatch", 'Proposal patchSource must be "ai_controller".');
  }

  if (proposal.policyHeadId !== params.context.activePolicyHead) {
    return reject(
      "policy_head_mismatch",
      `Proposal policyHeadId "${proposal.policyHeadId}" does not match active head "${params.context.activePolicyHead}".`,
    );
  }

  if (proposal.outcome === "proposal" && proposal.changes.length === 0) {
    return reject(
      "empty_proposal_with_changes",
      'Outcome "proposal" requires at least one bounded change.',
    );
  }

  if (proposal.outcome !== "proposal" && proposal.changes.length > 0) {
    return reject(
      "non_empty_proposal_without_changes",
      `Outcome "${proposal.outcome}" must not include patch changes.`,
    );
  }

  if (proposal.outcome !== "proposal") {
    return { accepted: true, proposal };
  }

  const script = params.context.currentCandidate.script;

  for (const change of proposal.changes) {
    const rejection = validateChangeAgainstScript({
      script,
      robot: params.context.robot,
      moduleCapabilities: params.context.moduleCapabilities,
      change,
    });

    if (rejection !== null) {
      return rejection;
    }
  }

  return { accepted: true, proposal };
}
