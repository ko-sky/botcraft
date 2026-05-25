import {
  LOCAL_AI_CONTROLLER_STRATEGY_ID,
  createMockLocalAiResetResult,
  createMockLocalAiTrainResult,
  type LocalAiControllerClient,
} from "@modubot/training";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadEnv } from "../config/env.js";
import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { resetAiTrainingSessionStore } from "../handlers/aiTrainingSessions.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";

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

  const train = vi.fn(async () =>
    createMockLocalAiTrainResult({
      policyVersion: 4,
      policyVersionBefore: 3,
      policyVersionAfter: 4,
    }),
  );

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

describe("EPIC-10 Stream B — /ai/run and /ai/train", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
    resetAiTrainingSessionStore();
  });

  it("POST /ai/run returns one inference attempt and does not call controller train", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient();
    setTrainingRunHandlerDeps({ createLocalAiControllerClient: () => client });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/ai/run",
      payload: { missionText: "drive 10 meters" },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ ok: true; data: Record<string, unknown> }>();

    expect(body.data.mode).toBe("inference");
    expect(body.data.learning).toEqual({
      mode: "inference",
      trainUpdateApplied: false,
      trainCalled: false,
      experiencesSubmitted: 0,
    });
    expect(body.data.policy).toMatchObject({
      before: { policyVersion: 3, checkpointId: "policy-v3" },
      after: { policyVersion: 3, checkpointId: "policy-v3" },
      trainUpdateApplied: false,
    });
    expect(body.data.attempt).toBeDefined();
    expect(client.train).not.toHaveBeenCalled();
    expect(client.suggest).toHaveBeenCalledTimes(1);

    await app.close();
  });

  it("POST /ai/run returns AI_CONTROLLER_UNAVAILABLE when controller is down", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () =>
        createMockLocalAiClient({
          isAvailable: async () => false,
        }),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/ai/run",
      payload: { missionText: "drive 10 meters" },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe(PRODUCT_ERROR_CODES.AI_CONTROLLER_UNAVAILABLE);

    await app.close();
  });

  it("POST /ai/run rejects invalid AI proposal before returning success", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () =>
        createMockLocalAiClient({
          suggest: async () => ({
            proposal: {
              outcome: "error",
              policyHeadId: "motor_duration_v1",
              patchSource: "ai_controller",
              strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
              rationale: "Mock invalid proposal",
              changes: [],
            },
          }),
        }),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/ai/run",
      payload: { missionText: "drive 10 meters" },
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe(PRODUCT_ERROR_CODES.AI_PROPOSAL_REJECTED);

    await app.close();
  });

  it("POST /ai/train submits experiences and may update policy version", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient({
      getMetadata: vi
        .fn()
        .mockResolvedValueOnce({
          version: "0.1.0-test",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          trainingSteps: 1,
          policyVersion: 3,
          checkpointId: "policy-v3",
          activePolicyHeadId: "motor_duration_v1",
        })
        .mockResolvedValueOnce({
          version: "0.1.0-test",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          trainingSteps: 1,
          policyVersion: 3,
          checkpointId: "policy-v3",
          activePolicyHeadId: "motor_duration_v1",
        })
        .mockResolvedValue({
          version: "0.1.0-test",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          trainingSteps: 2,
          policyVersion: 4,
          checkpointId: "policy-v4",
          activePolicyHeadId: "motor_duration_v1",
        }),
    });
    setTrainingRunHandlerDeps({ createLocalAiControllerClient: () => client });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/ai/train",
      payload: { missionText: "drive 10 meters", maxRuns: 3 },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ ok: true; data: Record<string, unknown> }>();

    expect(body.data.mode).toBe("learning");
    expect(body.data.policy).toMatchObject({
      before: { policyVersion: 3 },
      after: { policyVersion: 4 },
    });
    expect(client.train).toHaveBeenCalled();
    expect(Array.isArray(body.data.runs)).toBe(true);
    expect((body.data.runs as unknown[]).length).toBeGreaterThanOrEqual(1);

    await app.close();
  });

  it("POST /ai/train returns AI_CONTROLLER_UNAVAILABLE when controller is down", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () =>
        createMockLocalAiClient({
          isAvailable: async () => false,
        }),
    });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/ai/train",
      payload: { missionText: "drive 10 meters", maxRuns: 3 },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe(PRODUCT_ERROR_CODES.AI_CONTROLLER_UNAVAILABLE);

    await app.close();
  });

  it("POST /ai/train/start creates a live session and records policy update batches", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient({
      train: vi.fn(async (experiences) =>
        createMockLocalAiTrainResult({
          policyVersion: 4,
          policyVersionBefore: 3,
          policyVersionAfter: 4,
          experienceCount: experiences.length,
          rewardMean: 12,
          lossValue: 0.25,
        }),
      ),
    });
    setTrainingRunHandlerDeps({ createLocalAiControllerClient: () => client });

    const app = await buildServer(env);
    const startResponse = await app.inject({
      method: "POST",
      url: "/ai/train/start",
      payload: {
        missionText: "drive to target",
        targetPoint: { x: 35, y: 25 },
        totalAttempts: 50,
        batchSize: 10,
        stopOnSuccess: false,
        continueAfterSuccess: true,
      },
    });

    expect(startResponse.statusCode).toBe(200);
    const startBody = startResponse.json<{ ok: true; data: { sessionId: string } }>();

    let sessionBody:
      | {
          ok: true;
          data: {
            status: string;
            attempts: unknown[];
            bestAttemptId: string | null;
            policyUpdateEvents: unknown[];
            learningEvidence: { experiencesSubmitted: number };
          };
        }
      | undefined;

    for (let index = 0; index < 20; index += 1) {
      const response = await app.inject({
        method: "GET",
        url: `/ai/train/sessions/${startBody.data.sessionId}`,
      });
      sessionBody = response.json();
      if (sessionBody?.data.status !== "running") {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(sessionBody?.data.attempts.length).toBeGreaterThan(1);
    expect(sessionBody?.data.bestAttemptId).toEqual(expect.any(String));
    expect(sessionBody?.data.policyUpdateEvents.length).toBeGreaterThanOrEqual(1);
    expect(sessionBody?.data.learningEvidence.experiencesSubmitted).toBeGreaterThanOrEqual(1);
    expect(client.train).toHaveBeenCalled();

    await app.close();
  });

  it("POST /ai/train/start stops on success when stopOnSuccess=true", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({ createLocalAiControllerClient: () => createMockLocalAiClient() });

    const app = await buildServer(env);
    const startResponse = await app.inject({
      method: "POST",
      url: "/ai/train/start",
      payload: {
        missionText: "drive to target",
        targetPoint: { x: 33, y: 25 },
        totalAttempts: 50,
        batchSize: 10,
        stopOnSuccess: true,
        continueAfterSuccess: false,
      },
    });
    const sessionId = startResponse.json<{ ok: true; data: { sessionId: string } }>().data
      .sessionId;

    let status = "running";
    let stopReason: string | null = null;

    for (let index = 0; index < 20; index += 1) {
      const response = await app.inject({ method: "GET", url: `/ai/train/sessions/${sessionId}` });
      const body = response.json<{
        ok: true;
        data: { status: string; stopReason: string | null };
      }>();
      status = body.data.status;
      stopReason = body.data.stopReason;
      if (status !== "running") {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(status).toBe("success");
    expect(stopReason).toBe("success");

    await app.close();
  });

  it("POST /ai/train/sessions/:sessionId/stop marks a session stopped", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({ createLocalAiControllerClient: () => createMockLocalAiClient() });

    const app = await buildServer(env);
    const startResponse = await app.inject({
      method: "POST",
      url: "/ai/train/start",
      payload: {
        missionText: "drive to target",
        targetPoint: { x: 35, y: 25 },
        totalAttempts: 100,
        batchSize: 20,
        stopOnSuccess: false,
        continueAfterSuccess: true,
      },
    });
    const sessionId = startResponse.json<{ ok: true; data: { sessionId: string } }>().data
      .sessionId;

    const stopResponse = await app.inject({
      method: "POST",
      url: `/ai/train/sessions/${sessionId}/stop`,
    });

    expect(stopResponse.statusCode).toBe(200);
    expect(stopResponse.json().data.status).toBe("stopped");
    expect(stopResponse.json().data.stopReason).toBe("user_stopped");

    await app.close();
  });

  it("POST /ai/learning/reset returns baseline policy metadata", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const client = createMockLocalAiClient({
      getMetadata: vi
        .fn()
        .mockResolvedValueOnce({
          version: "0.1.0-test",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          trainingSteps: 5,
          policyVersion: 12,
          checkpointId: "policy-v12",
          activePolicyHeadId: "motor_duration_v1" as const,
        })
        .mockResolvedValueOnce({
          version: "0.1.0-test",
          strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
          trainingSteps: 0,
          policyVersion: 0,
          checkpointId: "policy-v0",
          activePolicyHeadId: "motor_duration_v1" as const,
        }),
      resetLearning: vi.fn(async () =>
        createMockLocalAiResetResult({
          message: "Policy reset to baseline (was v12, now v0).",
        }),
      ),
    });

    setTrainingRunHandlerDeps({ createLocalAiControllerClient: () => client });

    const app = await buildServer(env);
    const response = await app.inject({
      method: "POST",
      url: "/ai/learning/reset",
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.ok).toBe(true);
    expect(body.data.policyBefore.policyVersion).toBe(12);
    expect(body.data.policyAfter.policyVersion).toBe(0);
    expect(client.resetLearning).toHaveBeenCalledTimes(1);

    await app.close();
  });

  it("legacy POST /training/run with heuristic still works", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        trainingStrategy: "heuristic",
        maxRuns: 3,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.localAi.enabled).toBe(false);

    await app.close();
  });
});
