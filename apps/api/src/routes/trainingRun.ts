import type { FastifyInstance } from "fastify";

import { TRAINING_API_ROUTES } from "../contracts/trainingApi.js";
import { executeTrainingRun } from "../handlers/trainingRun.js";
import { resolveProductRequestId, sendProductResponse } from "../lib/productHttp.js";

export async function registerTrainingRunProductRoutes(app: FastifyInstance): Promise<void> {
  app.post(TRAINING_API_ROUTES.trainingRun.path, async (request, reply) => {
    const requestId = resolveProductRequestId(request.id);
    const response = await executeTrainingRun(request.body, requestId);
    return sendProductResponse(reply, response);
  });
}
