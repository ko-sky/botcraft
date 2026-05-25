import type {
  LocalAiControllerClient,
  LocalAiControllerMetadata,
  LocalAiControllerContext,
  LocalAiLearningResetResult,
  LocalAiTrainUpdateExperience,
  LocalAiTrainUpdateResult,
} from "@modubot/training";

import type { Env } from "../config/env.js";

const DEFAULT_CONTROLLER_URL = "http://127.0.0.1:8081";

export type LocalAiControllerClientConfig = {
  baseUrl: string;
  timeoutMs: number;
};

export function resolveLocalAiControllerConfig(env: Env): LocalAiControllerClientConfig {
  return {
    baseUrl: env.LOCAL_AI_CONTROLLER_URL ?? DEFAULT_CONTROLLER_URL,
    timeoutMs: env.LOCAL_AI_CONTROLLER_TIMEOUT_MS,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function mapAbortError(error: unknown): Error {
  if (error instanceof Error && error.name === "AbortError") {
    return new Error(`Local AI controller request timed out.`);
  }

  return error instanceof Error ? error : new Error("Local AI controller request failed.");
}

/** HTTP client for services/controller — optional at API startup. */
export function createLocalAiControllerClient(
  config: LocalAiControllerClientConfig,
): LocalAiControllerClient {
  return {
    async isAvailable(): Promise<boolean> {
      try {
        const response = await fetchWithTimeout(
          `${config.baseUrl}/health`,
          { method: "GET" },
          config.timeoutMs,
        );

        if (!response.ok) {
          return false;
        }

        const body = (await response.json()) as { status?: string };
        return body.status === "ok";
      } catch {
        return false;
      }
    },

    async suggest(
      context: LocalAiControllerContext,
      requestId?: string,
      options?: { inferenceOnly?: boolean },
    ): Promise<unknown> {
      try {
        const response = await fetchWithTimeout(
          `${config.baseUrl}/suggest`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              context,
              inferenceOnly: options?.inferenceOnly ?? true,
              ...(requestId !== undefined ? { requestId } : {}),
            }),
          },
          config.timeoutMs,
        );

        if (!response.ok) {
          const text = await response.text();
          throw new Error(
            `Local AI controller /suggest failed (${response.status}): ${text.slice(0, 200)}`,
          );
        }

        return response.json();
      } catch (error) {
        throw mapAbortError(error);
      }
    },

    async train(experiences: LocalAiTrainUpdateExperience[]): Promise<LocalAiTrainUpdateResult> {
      try {
        const response = await fetchWithTimeout(
          `${config.baseUrl}/train`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ experiences }),
          },
          config.timeoutMs,
        );

        if (!response.ok) {
          const text = await response.text();
          throw new Error(
            `Local AI controller /train failed (${response.status}): ${text.slice(0, 200)}`,
          );
        }

        return (await response.json()) as LocalAiTrainUpdateResult;
      } catch (error) {
        throw mapAbortError(error);
      }
    },

    async getMetadata(): Promise<LocalAiControllerMetadata> {
      try {
        const response = await fetchWithTimeout(
          `${config.baseUrl}/metadata`,
          { method: "GET" },
          config.timeoutMs,
        );

        if (!response.ok) {
          throw new Error(`Local AI controller /metadata failed (${response.status}).`);
        }

        const body = (await response.json()) as {
          version: string;
          strategyId: string;
          trainingSteps: number;
          policyVersion: number;
          checkpointId?: string;
          activePolicyHeadId?: "motor_duration_v1";
          updateCount?: number;
          totalExperienceCount?: number;
          lastRewardMean?: number;
          lastLossValue?: number;
          checkpointLoaded?: boolean;
        };

        return {
          version: body.version,
          strategyId: body.strategyId,
          trainingSteps: body.trainingSteps,
          policyVersion: body.policyVersion,
          ...(body.checkpointId !== undefined ? { checkpointId: body.checkpointId } : {}),
          ...(body.activePolicyHeadId !== undefined
            ? { activePolicyHeadId: body.activePolicyHeadId }
            : {}),
          ...(body.updateCount !== undefined ? { updateCount: body.updateCount } : {}),
          ...(body.totalExperienceCount !== undefined
            ? { totalExperienceCount: body.totalExperienceCount }
            : {}),
          ...(body.lastRewardMean !== undefined ? { lastRewardMean: body.lastRewardMean } : {}),
          ...(body.lastLossValue !== undefined ? { lastLossValue: body.lastLossValue } : {}),
          ...(body.checkpointLoaded !== undefined
            ? { checkpointLoaded: body.checkpointLoaded }
            : {}),
        };
      } catch (error) {
        throw mapAbortError(error);
      }
    },

    async resetLearning(): Promise<LocalAiLearningResetResult> {
      try {
        const response = await fetchWithTimeout(
          `${config.baseUrl}/learning/reset`,
          { method: "POST" },
          config.timeoutMs,
        );

        if (response.status === 404) {
          throw new Error("LEARNING_RESET_DISABLED");
        }

        if (!response.ok) {
          const text = await response.text();
          throw new Error(
            `Local AI controller /learning/reset failed (${response.status}): ${text.slice(0, 200)}`,
          );
        }

        return (await response.json()) as LocalAiLearningResetResult;
      } catch (error) {
        throw mapAbortError(error);
      }
    },
  };
}
