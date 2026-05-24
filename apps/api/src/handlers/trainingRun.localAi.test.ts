import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "@modubot/training";
import type { LocalAiControllerClient } from "@modubot/training";
import { afterEach, describe, expect, it } from "vitest";

import { loadEnv } from "../config/env.js";
import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";

function createMockLocalAiClient(
  overrides: Partial<LocalAiControllerClient> = {},
): LocalAiControllerClient {
  return {
    isAvailable: async () => true,
    suggest: async (context) => {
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
    },
    train: async () => ({
      status: "accepted_stub",
      message: "Mock train accepted",
      policyHeadId: "motor_duration_v1",
      weightsUpdated: true,
      experienceCount: 1,
      policyVersion: 1,
      trainingSteps: 1,
    }),
    getMetadata: async () => ({
      version: "0.1.0-test",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: 1,
      policyVersion: 1,
    }),
    ...overrides,
  };
}

describe("@modubot/api training run local_ai strategy", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
  });

  it("defaults to heuristic without local AI metadata changes", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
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

    await app.close();
  });

  it("uses mocked local_ai controller when requested", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createMockLocalAiClient(),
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
          trainUpdateStatus: string;
          experiencesSubmitted: number;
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
    expect(body.data.localAi.enabled).toBe(true);
    expect(body.data.localAi.available).toBe(true);
    expect(body.data.localAi.experiencesSubmitted).toBeGreaterThanOrEqual(1);
    expect(
      body.data.appliedInstructionPatches.some((patch) => patch.source === "ai_controller"),
    ).toBe(true);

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

  it("falls back to heuristic when explicitly allowed", async () => {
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
        maxRuns: 5,
        trainingStrategy: "local_ai",
        fallbackToHeuristic: true,
      },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        trainingStrategy: { id: string };
        localAi: { enabled: true; available: false; usedFallback: true };
      };
    }>();

    expect(body.data.trainingStrategy.id).toBe("drive_distance_duration_v1");
    expect(body.data.localAi).toEqual({
      enabled: true,
      available: false,
      reason: "unavailable",
      usedFallback: true,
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
});
