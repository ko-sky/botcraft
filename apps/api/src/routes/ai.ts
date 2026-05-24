import type { FastifyInstance } from "fastify";

import type { Env } from "../config/env.js";
import { AI_API_ROUTES } from "../contracts/aiApi.js";
import { executeAiRun } from "../handlers/aiRun.js";
import { executeAiTrain } from "../handlers/aiTrain.js";
import { resolveProductRequestId, sendProductResponse } from "../lib/productHttp.js";

export async function registerAiProductRoutes(app: FastifyInstance, env: Env): Promise<void> {
  app.post(AI_API_ROUTES.aiRun.path, async (request, reply) => {
    const requestId = resolveProductRequestId(request.id);
    const response = await executeAiRun(request.body, requestId, env);
    return sendProductResponse(reply, response);
  });

  app.post(AI_API_ROUTES.aiTrain.path, async (request, reply) => {
    const requestId = resolveProductRequestId(request.id);
    const response = await executeAiTrain(request.body, requestId, env);
    return sendProductResponse(reply, response);
  });
}
