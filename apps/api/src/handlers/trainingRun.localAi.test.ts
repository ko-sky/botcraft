import {
  LOCAL_AI_CONTROLLER_STRATEGY_ID,
  createMockLocalAiResetResult,
  createMockLocalAiTrainResult,
  type LocalAiControllerClient,
  type LocalAiTrainUpdateResult,
} from "@modubot/training";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadEnv } from "../config/env.js";
import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";

function createMockTrainResult(
  overrides: Partial<LocalAiTrainUpdateResult> = {},
): LocalAiTrainUpdateResult {
  return createMockLocalAiTrainResult({
    policyVersion: 4,
    policyVersionBefore: 3,
    policyVersionAfter: 4,
    checkpointIdBefore: "policy-v3",
    checkpointIdAfter: "policy-v4",
    rewardMean: 0.42,
    ...overrides,
  });
}

function createMockLocalAiClient(
  overrides: Partial<LocalAiControllerClient> = {},
): LocalAiControllerClient {
  const suggest = vi.fn(async (context: Parameters<LocalAiControllerClient["suggest"]>[0]) => {
    const changes = context.currentCandidate.script.commands.flatMap((command, commandIndex) => {
      if (command.op !== "ROTATE") {
        return [];
      }

      const nextValue = Math.round(command.durationMs * 3.531);

      return [
        {
          moduleId: command.moduleId,
          commandIndex,
          field: "durationMs" as const,
          previousValue: command.durationMs,
          nextValue,
          scaleFactor: 3.531,
        },
      ];
    });

    return {
      proposal: {
        outcome: "proposal",
        policyHeadId: "motor_duration_v1",
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.75,
        rationale: "Mock AI duration scale after undershoot",
        changes,
      },
    };
  });

  const train = vi.fn(async () => createMockTrainResult());
  const getMetadata = vi.fn(async () => ({
    version: "0.1.0-test",
    strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
    trainingSteps: 1,
    policyVersion: 3,
    checkpointId: "policy-v3",
    activePolicyHeadId: "motor_duration_v1" as const,
  }));

  return {
    isAvailable: async () => true,
    suggest,
    train,
    getMetadata,
    resetLearning: async () => createMockLocalAiResetResult(),
    ...overrides,
  };
}

describe("@modubot/api training run local_ai strategy", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
  });

  it("defaults to heuristic without local AI metadata changes", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient();
    const createClient = vi.fn(() => client);
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: createClient,
    });

    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: "drive 10 meters", maxRuns: 5 },
    });

    expect(response.statusCode).toBe(200);
    expect(
      response.json<{ data: { localAi: unknown; trainingStrategy: { id: string } } }>().data,
    ).toMatchObject({
      localAi: { enabled: false, available: false, reason: "not_implemented" },
      trainingStrategy: { id: "drive_distance_duration_v1" },
    });
    expect(createClient).not.toHaveBeenCalled();

    await app.close();
  });

  it("uses mocked local_ai controller when requested and returns learning evidence", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient();
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => client,
    });

    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        maxRuns: 5,
        trainingStrategy: "local_ai",
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        trainingStrategy: { id: string; patchSource: string };
        localAi: {
          enabled: true;
          available: true;
          strategy: string;
          usedFallback: boolean;
          trainUpdateStatus: string;
          experiencesSubmitted: number;
          controller?: {
            policyVersionBefore: number;
            policyVersionAfter: number;
            checkpointIdBefore: string;
            checkpointIdAfter: string;
          };
          learning?: {
            trainCalled: boolean;
            updateApplied: boolean;
            experienceCount: number;
          };
        };
        appliedInstructionPatches: Array<{ source: string }>;
      };
    }>();

    expect(body.data.trainingStrategy).toEqual(
      expect.objectContaining({
        id: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        patchSource: "ai_controller",
      }),
    );
    expect(body.data.localAi).toMatchObject({
      enabled: true,
      available: true,
      strategy: "local_ai",
      usedFallback: false,
      experiencesSubmitted: expect.any(Number),
    });
    expect(body.data.localAi.experiencesSubmitted).toBeGreaterThanOrEqual(1);
    expect(body.data.localAi.controller).toMatchObject({
      policyVersionBefore: 3,
      policyVersionAfter: 4,
      checkpointIdBefore: "policy-v3",
      checkpointIdAfter: "policy-v4",
    });
    expect(body.data.localAi.learning).toMatchObject({
      trainCalled: true,
      updateApplied: true,
      experienceCount: expect.any(Number),
    });
    expect(
      body.data.appliedInstructionPatches.some((patch) => patch.source === "ai_controller"),
    ).toBe(true);
    expect(client.suggest).toHaveBeenCalled();
    expect(client.getMetadata).toHaveBeenCalled();
    expect(client.train).toHaveBeenCalled();

    await app.close();
  });

  it("returns LOCAL_AI_UNAVAILABLE when controller is down", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () =>
        createMockLocalAiClient({ isAvailable: async () => false }),
    });

    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        trainingStrategy: "local_ai",
      },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      PRODUCT_ERROR_CODES.LOCAL_AI_UNAVAILABLE,
    );

    await app.close();
  });

  it("falls back to heuristic when explicitly allowed without calling /train", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient({ isAvailable: async () => false });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => client,
    });

    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        maxRuns: 5,
        trainingStrategy: "local_ai",
        fallbackToHeuristic: true,
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        trainingStrategy: { id: string };
        localAi: {
          enabled: true;
          available: false;
          usedFallback: true;
          strategy: string;
          learning?: { trainCalled: boolean; updateApplied: boolean };
        };
      };
    }>();

    expect(body.data.trainingStrategy.id).toBe("drive_distance_duration_v1");
    expect(body.data.localAi).toMatchObject({
      enabled: true,
      available: false,
      reason: "unavailable",
      usedFallback: true,
      strategy: "heuristic",
      learning: {
        trainCalled: false,
        updateApplied: false,
        experienceCount: 0,
      },
    });
    expect(client.train).not.toHaveBeenCalled();
    expect(client.suggest).not.toHaveBeenCalled();

    await app.close();
  });

  it("reports train failure without corrupting simulation result", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient({
      train: vi.fn(async () => {
        throw new Error("controller /train unavailable");
      }),
    });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => client,
    });

    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        maxRuns: 5,
        trainingStrategy: "local_ai",
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      ok: boolean;
      data: {
        stopReason: string;
        improvementSummary: { runCount: number; reachedTarget: boolean };
        localAi: {
          trainUpdateStatus: string;
          controller?: { policyVersionBefore: number; policyVersionAfter: number };
          learning?: { trainCalled: boolean; updateApplied: boolean; skippedReason?: string };
        };
      };
    }>();

    expect(body.ok).toBe(true);
    expect(body.data.improvementSummary.runCount).toBeGreaterThanOrEqual(2);
    expect(body.data.localAi.trainUpdateStatus).toBe("failed");
    expect(body.data.localAi.learning).toMatchObject({
      trainCalled: true,
      updateApplied: false,
      skippedReason: "train_request_failed",
    });
    expect(body.data.localAi.controller).toMatchObject({
      policyVersionBefore: 3,
      policyVersionAfter: 3,
    });

    await app.close();
  });

  it("rejects invalid controller output without crashing", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () =>
        createMockLocalAiClient({
          suggest: async () => ({
            proposal: {
              outcome: "proposal",
              policyHeadId: "motor_duration_v1",
              patchSource: "ai_controller",
              strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
              confidence: 0.1,
              rationale: "Invalid previous values",
              changes: [
                {
                  moduleId: "left_motor",
                  field: "durationMs",
                  previousValue: 1,
                  nextValue: 50_000,
                },
              ],
            },
          }),
        }),
    });

    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        maxRuns: 5,
        trainingStrategy: "local_ai",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ data: { stopReason: string } }>().data.stopReason).toBe(
      "patch_rejected",
    );

    await app.close();
  });

  it("rejects unsafe physical scale with safetyGuard evidence when fallback is false", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () =>
        createMockLocalAiClient({
          suggest: async (context) => {
            const duration = context.currentCandidate.script.commands[0]?.durationMs ?? 14_000;
            const unsafeScale = 8;

            return {
              proposal: {
                outcome: "proposal",
                policyHeadId: "motor_duration_v1",
                patchSource: "ai_controller",
                strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
                confidence: 0.7,
                rationale: "Unsafe physical scale mock",
                changes: [
                  {
                    moduleId: "left_motor",
                    commandIndex: 0,
                    field: "durationMs",
                    previousValue: duration,
                    nextValue: Math.round(duration * unsafeScale),
                    scaleFactor: unsafeScale,
                  },
                  {
                    moduleId: "right_motor",
                    commandIndex: 1,
                    field: "durationMs",
                    previousValue: duration,
                    nextValue: Math.round(duration * unsafeScale),
                    scaleFactor: unsafeScale,
                  },
                ],
              },
            };
          },
        }),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        maxRuns: 5,
        trainingStrategy: "local_ai",
        fallbackToHeuristic: false,
      },
    });

    const body = response.json<{
      data: {
        stopReason: string;
        localAi: {
          safetyGuard?: {
            applied: boolean;
            action: string;
            reason: string;
          };
        };
      };
    }>();

    expect(response.statusCode).toBe(200);
    expect(body.data.stopReason).toBe("patch_rejected");
    expect(body.data.localAi.safetyGuard).toMatchObject({
      applied: true,
      reason: "unsafe_physical_scale",
      action: "rejected",
    });

    await app.close();
  });

  it("falls back to heuristic with safetyGuard when fallbackToHeuristic is true", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () =>
        createMockLocalAiClient({
          suggest: async (context) => {
            const duration = context.currentCandidate.script.commands[0]?.durationMs ?? 14_000;
            const unsafeScale = 8;

            return {
              proposal: {
                outcome: "proposal",
                policyHeadId: "motor_duration_v1",
                patchSource: "ai_controller",
                strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
                confidence: 0.7,
                rationale: "Unsafe physical scale mock",
                changes: [
                  {
                    moduleId: "left_motor",
                    commandIndex: 0,
                    field: "durationMs",
                    previousValue: duration,
                    nextValue: Math.round(duration * unsafeScale),
                    scaleFactor: unsafeScale,
                  },
                  {
                    moduleId: "right_motor",
                    commandIndex: 1,
                    field: "durationMs",
                    previousValue: duration,
                    nextValue: Math.round(duration * unsafeScale),
                    scaleFactor: unsafeScale,
                  },
                ],
              },
            };
          },
        }),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        maxRuns: 3,
        trainingStrategy: "local_ai",
        fallbackToHeuristic: true,
      },
    });

    const body = response.json<{
      data: {
        stopReason: string;
        bestActualDistanceMeters: number;
        appliedInstructionPatches: Array<{ source: string }>;
        localAi: {
          safetyGuard?: { action: string };
        };
      };
    }>();

    expect(response.statusCode).toBe(200);
    expect(body.data.stopReason).toBe("success");
    expect(body.data.localAi.safetyGuard?.action).toBe("fallback_to_heuristic");
    expect(
      body.data.appliedInstructionPatches.some((p) => p.source === "heuristic_optimizer"),
    ).toBe(true);
    expect(body.data.bestActualDistanceMeters).toBeCloseTo(9.999, 2);

    await app.close();
  });
});
