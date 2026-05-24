import { LOCAL_AI_CONTROLLER_STRATEGY_ID } from "@modubot/training";
import type { LocalAiControllerClient } from "@modubot/training";
import { afterEach, describe, expect, it } from "vitest";

import { loadEnv } from "../config/env.js";
import { parseTrainingRunRequest } from "../contracts/trainingApi.js";
import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";
import { EPIC07_REGRESSION_ANCHOR } from "./epic07Anchor.js";
import { EPIC08_SAFETY_INVARIANTS } from "./epic08SafetyAnchor.js";

function createUnavailableClient(): LocalAiControllerClient {
  return {
    isAvailable: async () => false,
    suggest: async () => {
      throw new Error("should not be called");
    },
    train: async () => {
      throw new Error("should not be called");
    },
    getMetadata: async () => {
      throw new Error("should not be called");
    },
  };
}

function createInvalidProposalClient(): LocalAiControllerClient {
  return {
    isAvailable: async () => true,
    suggest: async () => ({
      proposal: {
        outcome: "proposal",
        policyHeadId: "motor_duration_v1",
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.1,
        rationale: "Invalid previous values — must not reach simulation",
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
    train: async () => ({
      status: "accepted_stub",
      message: "ok",
      policyHeadId: "motor_duration_v1",
      weightsUpdated: false,
      experienceCount: 0,
      policyVersion: 0,
      trainingSteps: 0,
    }),
    getMetadata: async () => ({
      version: "0.1.0-test",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: 0,
      policyVersion: 0,
    }),
  };
}

function createForbiddenFieldClient(): LocalAiControllerClient {
  return {
    isAvailable: async () => true,
    suggest: async () => ({
      proposal: {
        outcome: "proposal",
        policyHeadId: "motor_duration_v1",
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.9,
        rationale: "Bypass attempt with executable script field",
        changes: [],
        script: { scriptId: "evil", robotId: "x", version: "1", commands: [] },
      },
    }),
    train: async () => ({
      status: "accepted_stub",
      message: "ok",
      policyHeadId: "motor_duration_v1",
      weightsUpdated: false,
      experienceCount: 0,
      policyVersion: 0,
      trainingSteps: 0,
    }),
    getMetadata: async () => ({
      version: "0.1.0-test",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: 0,
      policyVersion: 0,
    }),
  };
}

function createTimeoutClient(): LocalAiControllerClient {
  return {
    isAvailable: async () => true,
    suggest: async () => {
      throw new Error("Local AI controller request timed out.");
    },
    train: async () => ({
      status: "accepted_stub",
      message: "ok",
      policyHeadId: "motor_duration_v1",
      weightsUpdated: false,
      experienceCount: 0,
      policyVersion: 0,
      trainingSteps: 0,
    }),
    getMetadata: async () => ({
      version: "0.1.0-test",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: 0,
      policyVersion: 0,
    }),
  };
}

describe("EPIC-08 regression & safety (Stream H)", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
  });

  it("defaults trainingStrategy to heuristic when omitted", () => {
    const request = parseTrainingRunRequest({ missionText: "drive 10 meters" });

    expect(request.trainingStrategy).toBe(EPIC08_SAFETY_INVARIANTS.defaultTrainingStrategy);
    expect(request.fallbackToHeuristic).toBe(false);
  });

  it("does not default to local_ai", () => {
    const request = parseTrainingRunRequest({ missionText: "drive 10 meters" });

    expect(request.trainingStrategy).not.toBe(EPIC08_SAFETY_INVARIANTS.optionalTrainingStrategy);
  });

  it("preserves EPIC-07 heuristic anchor when local_ai exists but is not requested", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: { missionText: EPIC07_REGRESSION_ANCHOR.missionText, maxRuns: 5 },
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      data: {
        stopReason: string;
        improvementSummary: { runCount: number };
        trainingStrategy: { id: string; patchSource: string };
        localAi: typeof EPIC08_SAFETY_INVARIANTS.localAiDisabledPlaceholder;
        bestScript: { commands: Array<{ durationMs: number }> } | null;
      };
    }>();

    expect(body.data.stopReason).toBe(EPIC07_REGRESSION_ANCHOR.expectedStopReason);
    expect(body.data.improvementSummary.runCount).toBe(EPIC07_REGRESSION_ANCHOR.expectedRunCount);
    expect(body.data.trainingStrategy.id).toBe(EPIC07_REGRESSION_ANCHOR.trainingStrategyId);
    expect(body.data.trainingStrategy.patchSource).toBe(EPIC07_REGRESSION_ANCHOR.patchSource);
    expect(body.data.localAi).toEqual(EPIC08_SAFETY_INVARIANTS.localAiDisabledPlaceholder);
    expect(body.data.bestScript?.commands[0]?.durationMs).toBe(
      EPIC07_REGRESSION_ANCHOR.patchedDurationMs,
    );

    await app.close();
  });

  it("rejects invalid AI proposals without a second simulation run", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createInvalidProposalClient(),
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
        stopReason: string;
        runs: unknown[];
        appliedInstructionPatches: unknown[];
      };
    }>();

    expect(body.data.stopReason).toBe("patch_rejected");
    expect(body.data.runs).toHaveLength(1);
    expect(body.data.appliedInstructionPatches).toHaveLength(0);

    await app.close();
  });

  it("rejects forbidden executable fields in AI proposals", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createForbiddenFieldClient(),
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
      data: { stopReason: string; runs: unknown[] };
    }>();

    expect(body.data.stopReason).toBe("patch_rejected");
    expect(body.data.runs).toHaveLength(1);

    await app.close();
  });

  it("handles controller suggest timeout without crashing the API", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createTimeoutClient(),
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
      data: { stopReason: string; runs: unknown[]; finalStatus: string };
    }>();

    expect(body.data.stopReason).toBe("patch_rejected");
    expect(body.data.runs).toHaveLength(1);
    expect(body.data.finalStatus).toBe("completed");

    await app.close();
  });

  it("returns LOCAL_AI_UNAVAILABLE when controller is down and fallback is disabled", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createUnavailableClient(),
    });

    const app = await buildServer(env);

    const response = await app.inject({
      method: "POST",
      url: "/training/run",
      payload: {
        missionText: "drive 10 meters",
        trainingStrategy: "local_ai",
        fallbackToHeuristic: false,
      },
    });

    expect(response.statusCode).toBe(503);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      PRODUCT_ERROR_CODES.LOCAL_AI_UNAVAILABLE,
    );

    await app.close();
  });

  it("falls back to heuristic when controller is unavailable and fallback is enabled", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    setTrainingRunHandlerDeps({
      createLocalAiControllerClient: () => createUnavailableClient(),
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
        trainingStrategy: { id: string; patchSource: string };
        localAi: { usedFallback: boolean; reason: string };
        stopReason: string;
      };
    }>();

    expect(body.data.trainingStrategy.id).toBe(EPIC08_SAFETY_INVARIANTS.heuristicPatchStrategyId);
    expect(body.data.trainingStrategy.patchSource).toBe(
      EPIC08_SAFETY_INVARIANTS.heuristicPatchSource,
    );
    expect(body.data.localAi.usedFallback).toBe(true);
    expect(body.data.stopReason).toBe(EPIC07_REGRESSION_ANCHOR.expectedStopReason);

    await app.close();
  });

  it("starts API health without requiring a controller", async () => {
    const env = loadEnv({ ...process.env, NODE_ENV: "test" });
    const app = await buildServer(env);

    const health = await app.inject({ method: "GET", url: "/health" });

    expect(health.statusCode).toBe(200);
    expect(health.json<{ status: string }>().status).toBe("ok");

    await app.close();
  });
});
