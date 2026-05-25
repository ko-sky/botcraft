import { describe, expect, it, vi } from "vitest";

import {
  createBaselineUndershootResult,
  drive10mBaselineScript,
  DRIVE_10M_TOLERANCE_METERS,
} from "../../fixtures/drive10mBaseline.js";
import { simpleCarV1RobotDefinition } from "../../fixtures/simpleCarRobot.js";
import { centeredStartPose, computeReachPointPlan, drive10mMissionIntent } from "@modubot/domain";
import { compileReachPointMission } from "@modubot/compiler";
import { parseDifferentialDrivePhases } from "@modubot/dsl";
import { buildTrainingRun } from "../../scoring/buildTrainingRun.js";
import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "../constants.js";
import type { LocalAiControllerClient } from "../client/types.js";
import {
  createMockLocalAiResetResult,
  createMockLocalAiTrainResult,
} from "../client/testFixtures.js";
import { createLocalAiControllerPatchStrategy } from "./localAiControllerPatchStrategy.js";

describe("createLocalAiControllerPatchStrategy", () => {
  it("rejects invalid controller proposals safely", async () => {
    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async () => ({
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.5,
          rationale: "Bad proposal",
          changes: [
            {
              moduleId: "left_motor",
              field: "durationMs",
              previousValue: 999,
              nextValue: 50_000,
            },
          ],
        },
      }),
      train: async () =>
        createMockLocalAiTrainResult({
          experienceCount: 1,
          policyVersion: 0,
          policyVersionAfter: 0,
        }),
      getMetadata: async () => ({
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 0,
        policyVersion: 0,
      }),
      resetLearning: async () => createMockLocalAiResetResult(),
    };

    const strategy = createLocalAiControllerPatchStrategy({ client });
    const run = buildTrainingRun({
      runId: "run-0",
      runIndex: 0,
      scriptVersion: drive10mBaselineScript.version,
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
      reason: "Undershoot",
    });

    const result = await strategy.proposePatch({
      script: drive10mBaselineScript,
      metrics: run.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
      session: {
        sessionId: "sess-local-ai",
        sourceText: "drive 10 meters",
        intent: drive10mMissionIntent,
        initialScript: drive10mBaselineScript,
        latestRun: run,
        runs: [run],
        appliedInstructionPatches: [],
        maxRuns: 5,
      },
    });

    expect(result.status).toBe("rejected");
    expect(result.issues.some((issue) => issue.code === "previous_value_mismatch")).toBe(true);
  });

  it("applies validated controller proposals", async () => {
    const leftDuration = drive10mBaselineScript.commands[0]!.durationMs;
    const rightDuration = drive10mBaselineScript.commands[1]!.durationMs;

    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async () => ({
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.75,
          rationale: "Scale duration after undershoot",
          changes: [
            {
              moduleId: "left_motor",
              commandIndex: 0,
              field: "durationMs",
              previousValue: leftDuration,
              nextValue: 49_427,
              scaleFactor: 3.531,
            },
            {
              moduleId: "right_motor",
              commandIndex: 1,
              field: "durationMs",
              previousValue: rightDuration,
              nextValue: 49_427,
              scaleFactor: 3.531,
            },
          ],
        },
      }),
      train: vi.fn(),
      getMetadata: async () => ({
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 0,
        policyVersion: 0,
      }),
      resetLearning: async () => createMockLocalAiResetResult(),
    };

    const strategy = createLocalAiControllerPatchStrategy({ client });
    const run = buildTrainingRun({
      runId: "run-0",
      runIndex: 0,
      scriptVersion: drive10mBaselineScript.version,
      script: drive10mBaselineScript,
      result: createBaselineUndershootResult(),
      targetDistanceMeters: 10,
      toleranceMeters: DRIVE_10M_TOLERANCE_METERS,
      reason: "Undershoot",
    });

    const result = await strategy.proposePatch({
      script: drive10mBaselineScript,
      metrics: run.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
      session: {
        sessionId: "sess-local-ai",
        sourceText: "drive 10 meters",
        intent: drive10mMissionIntent,
        initialScript: drive10mBaselineScript,
        latestRun: run,
        runs: [run],
        appliedInstructionPatches: [],
        maxRuns: 5,
      },
    });

    expect(result.status).toBe("patched");
    expect(result.patchSource).toBe("ai_controller");
    expect(result.patchedScript.commands[0]?.durationMs).toBe(49_427);
  });

  it("uses phase recovery instead of full-script AI patch for reach_point after acceptable heading", async () => {
    const intent = {
      type: "reach_point_2d" as const,
      target: { x: 21.95, y: 15.76 },
      startPose: centeredStartPose(),
      toleranceMeters: 0.2,
    };
    const plan = computeReachPointPlan(intent);
    const compiled = compileReachPointMission(intent, simpleCarV1RobotDefinition);
    const initialPhases = parseDifferentialDrivePhases(compiled.script.commands)!;
    const initialTurn = initialPhases.find((phase) => phase.kind === "turn_in_place")!;
    const initialDrive = initialPhases.find((phase) => phase.kind === "straight_drive")!;

    const client: LocalAiControllerClient = {
      isAvailable: async () => true,
      suggest: async (context) => ({
        proposal: {
          outcome: "proposal",
          policyHeadId: "motor_duration_v1",
          patchSource: "ai_controller",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          confidence: 0.75,
          rationale: "Unsafe full script scale",
          changes: context.currentCandidate.script.commands.map((command, commandIndex) => ({
            moduleId: command.moduleId,
            commandIndex,
            field: "durationMs" as const,
            previousValue: command.durationMs,
            nextValue: Math.round(command.durationMs * 3.54),
            scaleFactor: 3.54,
          })),
        },
      }),
      train: vi.fn(),
      getMetadata: async () => ({
        version: "0.1.0",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        trainingSteps: 0,
        policyVersion: 0,
      }),
      resetLearning: async () => createMockLocalAiResetResult(),
    };

    const run = buildTrainingRun({
      runId: "run-0",
      runIndex: 0,
      scriptVersion: compiled.script.version,
      script: compiled.script,
      result: {
        status: "failed",
        targetDistanceMeters: plan.driveDistanceMeters,
        actualDistanceMeters: 2.752,
        errorMeters: 6.777,
        durationMs: 15_888,
        batteryUsedWh: 0.9,
        telemetry: [],
        distanceToTargetMeters: 6.977,
        finalPose: {
          x: plan.startPose.x + Math.cos(plan.desiredHeadingRad) * 2.752,
          y: plan.startPose.y + Math.sin(plan.desiredHeadingRad) * 2.752,
          headingRad: plan.desiredHeadingRad + (0.5 * Math.PI) / 180,
        },
      },
      targetDistanceMeters: plan.driveDistanceMeters,
      toleranceMeters: 0.2,
      missionIntent: intent,
    });

    const result = await createLocalAiControllerPatchStrategy({ client }).proposePatch({
      script: compiled.script,
      metrics: run.metrics,
      robot: simpleCarV1RobotDefinition,
      patchSequence: 1,
      session: {
        sessionId: "sess-reach-local-ai",
        sourceText: "reach point",
        intent,
        initialScript: compiled.script,
        latestRun: run,
        runs: [run],
        appliedInstructionPatches: [],
        maxRuns: 5,
      },
    });

    expect(result.status).toBe("patched");
    expect(result.patchSource).toBe("phase_recovery");
    expect(result.patchReason).toContain("Rejected full-script AI proposal");
    expect(result.instructionPatch.phaseEvidence).toMatchObject({
      patchedPhase: "drive_forward",
      frozenPhase: "differential_turn",
      headingGate: "accepted",
    });

    const patchedPhases = parseDifferentialDrivePhases(result.patchedScript.commands)!;
    expect(patchedPhases.find((phase) => phase.kind === "turn_in_place")?.durationMs).toBe(
      initialTurn.durationMs,
    );
    expect(
      patchedPhases.find((phase) => phase.kind === "straight_drive")?.durationMs,
    ).toBeGreaterThan(initialDrive.durationMs);
  });
});
