import { drive10mMissionIntent } from "@modubot/domain";
import { describe, expect, it } from "vitest";

import {
  DRIVE_10M_TOLERANCE_METERS,
  drive10mBaselineScript,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { createDefaultTrainingConfig } from "../../schemas/config.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID, LOCAL_AI_DEFAULT_POLICY_HEAD_ID } from "../constants.js";
import { buildLocalAiControllerContext } from "./buildContext.js";
import {
  buildModuleCapabilityRefs,
  validateLocalAiControllerProposal,
} from "./validateProposal.js";

function buildBaselineContext() {
  const latestRun = {
    runId: "run-0",
    runIndex: 0,
    scriptVersion: drive10mBaselineScript.version,
    script: drive10mBaselineScript,
    status: "completed" as const,
    missionStatus: "failed" as const,
    reason: "Undershoot",
    metrics: {
      missionStatus: "failed" as const,
      targetDistanceMeters: 10,
      toleranceMeters: 0.2,
      actualDistanceMeters: 2.832,
      errorMeters: -7.168,
      absoluteDistanceErrorMeters: 7.168,
      distanceDeviation: "undershoot" as const,
      durationMs: 14_000,
      batteryUsedWh: 1,
      telemetrySampleCount: 0,
      reason: "Undershoot",
    },
    score: {
      value: -7.168,
      success: false,
      absoluteDistanceErrorMeters: 7.168,
      signedDistanceErrorMeters: -7.168,
      distanceDeviation: "undershoot" as const,
      batteryUsedWh: 1,
      durationMs: 14_000,
    },
    telemetrySummary: {
      sampleCount: 0,
      durationMs: 14_000,
      finalDistanceMeters: 2.832,
      finalVelocityMps: 0,
      finalBatteryRemainingWh: 99,
    },
  };

  return buildLocalAiControllerContext({
    sessionId: "sess-ai-boundary",
    sourceText: "drive 10 meters",
    robot: simpleCarV1RobotDefinition,
    mission: drive10mMissionIntent,
    currentScript: drive10mBaselineScript,
    loopResult: {
      session: {
        sessionId: "sess-ai-boundary",
        config: createDefaultTrainingConfig({
          sessionId: "sess-ai-boundary",
          robotId: simpleCarV1RobotDefinition.robotId,
          sourceText: "drive 10 meters",
          targetDistanceMeters: 10,
          toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
        }),
        status: "running",
        runs: [latestRun],
        bestRun: null,
        issues: [],
      },
      initialScript: drive10mBaselineScript,
      bestScript: null,
      appliedInstructionPatches: [],
    },
    latestRun,
  });
}

describe("buildModuleCapabilityRefs", () => {
  it("lists patchable motor fields only for actuation modules", () => {
    const refs = buildModuleCapabilityRefs(simpleCarV1RobotDefinition);

    expect(refs).toEqual([
      {
        moduleId: "left_motor",
        moduleType: "motor",
        patchableFields: ["durationMs", "speed"],
      },
      {
        moduleId: "right_motor",
        moduleType: "motor",
        patchableFields: ["durationMs", "speed"],
      },
    ]);
  });
});

describe("buildLocalAiControllerContext", () => {
  it("assembles module-aware session context from training state", () => {
    const context = buildBaselineContext();

    expect(context.sessionId).toBe("sess-ai-boundary");
    expect(context.activePolicyHead).toBe(LOCAL_AI_DEFAULT_POLICY_HEAD_ID);
    expect(context.moduleCapabilities).toHaveLength(2);
    expect(context.currentCandidate.script).toEqual(drive10mBaselineScript);
    expect(context.instructionSession.versions).toHaveLength(1);
    expect(context.appliedPatches).toEqual([]);
  });
});

describe("validateLocalAiControllerProposal", () => {
  it("accepts a bounded motor duration patch proposal", () => {
    const context = buildBaselineContext();

    const result = validateLocalAiControllerProposal({
      context,
      rawProposal: {
        outcome: "proposal",
        policyHeadId: LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.82,
        rationale: "Increase motor duration to reduce undershoot toward 10 m target.",
        changes: [
          {
            moduleId: "left_motor",
            field: "durationMs",
            previousValue: 14_000,
            nextValue: 49_427,
          },
          {
            moduleId: "right_motor",
            field: "durationMs",
            previousValue: 14_000,
            nextValue: 49_427,
          },
        ],
      },
    });

    expect(result.accepted).toBe(true);
    if (result.accepted) {
      expect(result.proposal.changes).toHaveLength(2);
    }
  });

  it("accepts no_proposal without changes", () => {
    const context = buildBaselineContext();

    const result = validateLocalAiControllerProposal({
      context,
      rawProposal: {
        outcome: "no_proposal",
        policyHeadId: LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.1,
        rationale: "Insufficient signal for a safe patch this iteration.",
        changes: [],
      },
    });

    expect(result.accepted).toBe(true);
  });

  it("rejects proposals containing executable script fields", () => {
    const context = buildBaselineContext();

    const result = validateLocalAiControllerProposal({
      context,
      rawProposal: {
        outcome: "proposal",
        policySource: "ai_controller",
        policyHeadId: LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.9,
        rationale: "Bypass attempt",
        changes: [],
        script: drive10mBaselineScript,
      },
    });

    expect(result.accepted).toBe(false);
    if (!result.accepted) {
      expect(result.code).toBe("forbidden_field");
    }
  });

  it("rejects forbidden top-level executable artifact keys", () => {
    const context = buildBaselineContext();

    const result = validateLocalAiControllerProposal({
      context,
      rawProposal: {
        outcome: "proposal",
        policyHeadId: LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.9,
        rationale: "Inject commands",
        changes: [],
        commands: drive10mBaselineScript.commands,
      },
    });

    expect(result.accepted).toBe(false);
    if (!result.accepted) {
      expect(result.code).toBe("forbidden_field");
    }
  });

  it("rejects unknown module ids", () => {
    const context = buildBaselineContext();

    const result = validateLocalAiControllerProposal({
      context,
      rawProposal: {
        outcome: "proposal",
        policyHeadId: LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.5,
        rationale: "Patch nonexistent module",
        changes: [
          {
            moduleId: "camera_front",
            field: "durationMs",
            previousValue: 1000,
            nextValue: 2000,
          },
        ],
      },
    });

    expect(result.accepted).toBe(false);
    if (!result.accepted) {
      expect(result.code).toBe("unknown_module");
    }
  });

  it("rejects previous value mismatch against current candidate", () => {
    const context = buildBaselineContext();

    const result = validateLocalAiControllerProposal({
      context,
      rawProposal: {
        outcome: "proposal",
        policyHeadId: LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.7,
        rationale: "Stale previous value",
        changes: [
          {
            moduleId: "left_motor",
            field: "durationMs",
            previousValue: 10_000,
            nextValue: 20_000,
          },
        ],
      },
    });

    expect(result.accepted).toBe(false);
    if (!result.accepted) {
      expect(result.code).toBe("previous_value_mismatch");
    }
  });

  it("rejects speed above module maxSpeed", () => {
    const context = buildBaselineContext();

    const result = validateLocalAiControllerProposal({
      context,
      rawProposal: {
        outcome: "proposal",
        policyHeadId: LOCAL_AI_DEFAULT_POLICY_HEAD_ID,
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.6,
        rationale: "Excessive speed",
        changes: [
          {
            moduleId: "left_motor",
            field: "speed",
            previousValue: 0.7,
            nextValue: 99,
          },
        ],
      },
    });

    expect(result.accepted).toBe(false);
    if (!result.accepted) {
      expect(result.code).toBe("value_out_of_bounds");
    }
  });
});
