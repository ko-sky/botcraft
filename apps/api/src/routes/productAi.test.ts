import {
  LOCAL_AI_CONTROLLER_STRATEGY_ID,
  createMockLocalAiTrainResult,
  type LocalAiControllerClient,
} from "@modubot/training";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadEnv } from "../config/env.js";
import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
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
    ...overrides,
  };
}

describe("EPIC-10 Stream B — /ai/run and /ai/train", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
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
