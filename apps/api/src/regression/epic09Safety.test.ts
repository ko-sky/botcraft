import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  LOCAL_AI_CONTROLLER_STRATEGY_ID,
  PATCH_MAX_DURATION_SCALE,
  PATCH_MIN_DURATION_SCALE,
  createMockLocalAiTrainResult,
  createStatefulLocalAiControllerClient,
} from "@modubot/training";
import type { LocalAiControllerClient } from "@modubot/training";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loadEnv } from "../config/env.js";
import { parseTrainingRunRequest } from "../contracts/trainingApi.js";
import { PRODUCT_ERROR_CODES } from "../contracts/productErrors.js";
import { resetTrainingRunHandlerDeps, setTrainingRunHandlerDeps } from "../handlers/trainingRun.js";
import { buildServer } from "../server.js";
import { EPIC07_REGRESSION_ANCHOR } from "./epic07Anchor.js";
import { EPIC08_SAFETY_INVARIANTS } from "./epic08SafetyAnchor.js";
import { EPIC09_SAFETY_INVARIANTS } from "./epic09SafetyAnchor.js";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "../../../..");

function createExecutableScriptClient(): LocalAiControllerClient {
  return {
    isAvailable: async () => true,
    suggest: async () => ({
      proposal: {
        outcome: "proposal",
        policyHeadId: "motor_duration_v1",
        patchSource: "ai_controller",
        strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
        confidence: 0.99,
        rationale: "Attempt to bypass validation with executable script",
        changes: [],
        script: {
          scriptId: "evil",
          robotId: "simple_car_v1",
          version: "1",
          commands: [{ moduleId: "left_motor", op: "ROTATE", durationMs: 999_999 }],
        },
      },
    }),
    train: async () =>
      createMockLocalAiTrainResult({ experienceCount: 0, policyVersion: 0, policyVersionAfter: 0 }),
    getMetadata: async () => ({
      version: "0.1.0-test",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: 0,
      policyVersion: 0,
    }),
  };
}

function createTrainFailureClient(): LocalAiControllerClient {
  const client = createStatefulLocalAiControllerClient();

  return {
    ...client,
    train: vi.fn(async () => {
      throw new Error("controller /train unavailable");
    }),
  };
}

function createSkippedTrainClient(): LocalAiControllerClient {
  return {
    isAvailable: async () => true,
    suggest: async (context) => {
      const changes = context.currentCandidate.script.commands.flatMap((command, commandIndex) => {
        if (command.op !== "ROTATE") {
          return [];
        }

        return [
          {
            moduleId: command.moduleId,
            commandIndex,
            field: "durationMs" as const,
            previousValue: command.durationMs,
            nextValue: Math.round(command.durationMs * 3.531),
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
          rationale: "Mock bounded proposal",
          changes,
        },
      };
    },
    train: async () =>
      createMockLocalAiTrainResult({
        status: "skipped",
        updateApplied: false,
        weightsUpdated: false,
        experienceCount: 1,
        policyVersion: 0,
        policyVersionBefore: 0,
        policyVersionAfter: 0,
        checkpointIdBefore: "policy-v0",
        checkpointIdAfter: "policy-v0",
        rewardMean: 0.1,
        skippedReason: "zero_parameter_delta",
      }),
    getMetadata: async () => ({
      version: "0.1.0-test",
      strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
      trainingSteps: 0,
      policyVersion: 0,
      checkpointId: "policy-v0",
      checkpointLoaded: false,
    }),
  };
}

describe("EPIC-09 Stream H — regression, safety & failure modes", () => {
  afterEach(() => {
    resetTrainingRunHandlerDeps();
  });

  describe("EPIC-07/08 regression anchors preserved", () => {
    it("defaults trainingStrategy to heuristic when omitted", () => {
      const request = parseTrainingRunRequest({ missionText: "drive 10 meters" });

      expect(request.trainingStrategy).toBe(EPIC09_SAFETY_INVARIANTS.defaultTrainingStrategy);
      expect(request.fallbackToHeuristic).toBe(false);
    });

    it("preserves EPIC-07 heuristic training anchor without local_ai", async () => {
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
          improvementSummary: { runCount: number; reachedTarget: boolean };
          trainingStrategy: { id: string; patchSource: string };
          localAi: typeof EPIC08_SAFETY_INVARIANTS.localAiDisabledPlaceholder;
          bestScript: { commands: Array<{ durationMs: number }> } | null;
        };
      }>();

      expect(body.data.stopReason).toBe(EPIC07_REGRESSION_ANCHOR.expectedStopReason);
      expect(body.data.improvementSummary.runCount).toBe(EPIC07_REGRESSION_ANCHOR.expectedRunCount);
      expect(body.data.improvementSummary.reachedTarget).toBe(true);
      expect(body.data.trainingStrategy.id).toBe(EPIC07_REGRESSION_ANCHOR.trainingStrategyId);
      expect(body.data.localAi).toEqual(EPIC08_SAFETY_INVARIANTS.localAiDisabledPlaceholder);
      expect(body.data.bestScript?.commands[0]?.durationMs).toBe(
        EPIC07_REGRESSION_ANCHOR.patchedDurationMs,
      );

      await app.close();
    });
  });

  describe("proposal validation gate (AI advises, backend validates)", () => {
    it("rejects invalid AI proposals before a second simulation run", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => ({
          isAvailable: async () => true,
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
          train: async () =>
            createMockLocalAiTrainResult({
              experienceCount: 0,
              policyVersion: 0,
              policyVersionAfter: 0,
            }),
          getMetadata: async () => ({
            version: "0.1.0-test",
            strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
            trainingSteps: 0,
            policyVersion: 0,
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
      const body = response.json<{
        data: { stopReason: string; runs: unknown[]; appliedInstructionPatches: unknown[] };
      }>();
      expect(body.data.stopReason).toBe("patch_rejected");
      expect(body.data.runs).toHaveLength(1);
      expect(body.data.appliedInstructionPatches).toHaveLength(0);

      await app.close();
    });

    it("rejects forbidden executable fields in AI proposals", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => createExecutableScriptClient(),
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
      const body = response.json<{ data: { stopReason: string; runs: unknown[] } }>();
      expect(body.data.stopReason).toBe("patch_rejected");
      expect(body.data.runs).toHaveLength(1);

      await app.close();
    });

    it("returns bounded InstructionPatch changes after policy update", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      const client = createStatefulLocalAiControllerClient();
      setTrainingRunHandlerDeps({ createLocalAiControllerClient: () => client });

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
          appliedInstructionPatches: Array<{
            source: string;
            changes: Array<{ field: string; scaleFactor?: number }>;
          }>;
        };
      }>();

      const aiPatches = body.data.appliedInstructionPatches.filter(
        (patch) => patch.source === "ai_controller",
      );
      expect(aiPatches.length).toBeGreaterThanOrEqual(1);

      for (const patch of aiPatches) {
        for (const change of patch.changes) {
          expect(change.field).toBe("durationMs");
          if (change.scaleFactor !== undefined) {
            expect(change.scaleFactor).toBeGreaterThanOrEqual(PATCH_MIN_DURATION_SCALE);
            expect(change.scaleFactor).toBeLessThanOrEqual(PATCH_MAX_DURATION_SCALE);
          }
        }
      }

      await app.close();
    });
  });

  describe("learning train failure modes", () => {
    it("skipped train does not increment policyVersion in learning evidence", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => createSkippedTrainClient(),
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

      expect(response.statusCode).toBe(EPIC09_SAFETY_INVARIANTS.trainFailureHttpStatus);

      const body = response.json<{
        data: {
          localAi: {
            controller?: { policyVersionBefore: number; policyVersionAfter: number };
            learning?: { updateApplied: boolean };
          };
        };
      }>();

      expect(body.data.localAi.learning?.updateApplied).toBe(false);
      expect(body.data.localAi.controller?.policyVersionBefore).toBe(0);
      expect(body.data.localAi.controller?.policyVersionAfter).toBe(0);

      await app.close();
    });

    it("failed train does not corrupt checkpoint or simulation success", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => createTrainFailureClient(),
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

      expect(response.statusCode).toBe(EPIC09_SAFETY_INVARIANTS.trainFailureHttpStatus);

      const body = response.json<{
        ok: boolean;
        data: {
          stopReason: string;
          improvementSummary: { runCount: number; reachedTarget: boolean };
          localAi: {
            trainUpdateStatus: string;
            controller?: { policyVersionBefore: number; policyVersionAfter: number };
            learning?: { updateApplied: boolean; skippedReason?: string };
          };
        };
      }>();

      expect(body.ok).toBe(true);
      expect(body.data.stopReason).toBe(EPIC07_REGRESSION_ANCHOR.expectedStopReason);
      expect(body.data.improvementSummary.runCount).toBeGreaterThanOrEqual(2);
      expect(body.data.improvementSummary.reachedTarget).toBe(true);
      expect(body.data.localAi.trainUpdateStatus).toBe("failed");
      expect(body.data.localAi.learning?.updateApplied).toBe(false);
      expect(body.data.localAi.controller?.policyVersionBefore).toBe(
        body.data.localAi.controller?.policyVersionAfter,
      );

      await app.close();
    });
  });

  describe("controller availability & fallback", () => {
    it("returns LOCAL_AI_UNAVAILABLE when controller is down and fallback disabled", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => ({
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
        }),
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

    it("falls back to heuristic when controller unavailable and fallback enabled", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => ({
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
          fallbackToHeuristic: true,
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json<{
        data: {
          trainingStrategy: { id: string };
          localAi: { usedFallback: boolean; strategy?: string };
        };
      }>();
      expect(body.data.trainingStrategy.id).toBe(EPIC09_SAFETY_INVARIANTS.heuristicPatchStrategyId);
      expect(body.data.localAi.usedFallback).toBe(true);

      await app.close();
    });

    it("handles controller suggest timeout without crashing the API", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => ({
          isAvailable: async () => true,
          suggest: async () => {
            throw new Error("Local AI controller request timed out.");
          },
          train: async () =>
            createMockLocalAiTrainResult({
              experienceCount: 0,
              policyVersion: 0,
              policyVersionAfter: 0,
            }),
          getMetadata: async () => ({
            version: "0.1.0-test",
            strategyId: LOCAL_AI_CONTROLLER_STRATEGY_ID,
            trainingSteps: 0,
            policyVersion: 0,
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
      const body = response.json<{ data: { stopReason: string; runs: unknown[] } }>();
      expect(body.data.stopReason).toBe("patch_rejected");
      expect(body.data.runs).toHaveLength(1);

      await app.close();
    });
  });

  describe("degraded controller metadata", () => {
    it("continues training when controller reports checkpointLoaded=false", async () => {
      const env = loadEnv({ ...process.env, NODE_ENV: "test" });
      setTrainingRunHandlerDeps({
        createLocalAiControllerClient: () => createSkippedTrainClient(),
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
      expect(response.json<{ ok: boolean }>().ok).toBe(true);

      await app.close();
    });
  });

  describe("docker smoke contracts (no Docker required in CI)", () => {
    it("default docker:smoke remains web+api only without controller profile", () => {
      const defaultSmoke = readFileSync(
        join(repoRoot, EPIC09_SAFETY_INVARIANTS.defaultSmokeScript),
        "utf8",
      );

      expect(defaultSmoke).toContain("web + api only");
      expect(defaultSmoke).not.toContain("--profile ai-lab");
      expect(defaultSmoke).toContain("heuristic_optimizer");
      expect(defaultSmoke).toContain("LOCAL_AI_UNAVAILABLE");
    });

    it("learning smoke script requires controller checks separately from default smoke", () => {
      const learningSmoke = readFileSync(
        join(repoRoot, EPIC09_SAFETY_INVARIANTS.learningSmokeScript),
        "utf8",
      );
      const aiLabSmoke = readFileSync(
        join(repoRoot, EPIC09_SAFETY_INVARIANTS.aiLabSmokeScript),
        "utf8",
      );

      expect(learningSmoke).toContain("/learning/status");
      expect(learningSmoke).toContain("trainingStrategy");
      expect(learningSmoke).toContain("local_ai");
      expect(aiLabSmoke).toContain("docker:smoke:learning");
      expect(aiLabSmoke).toContain("Prerequisite");
    });
  });
});
