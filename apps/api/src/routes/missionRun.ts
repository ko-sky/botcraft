import type { FastifyInstance } from "fastify";

import { PRODUCT_API_ROUTES } from "../contracts/productApi.js";
import { executeMissionRun } from "../handlers/missionRun.js";
import { resolveProductRequestId, sendProductResponse } from "../lib/productHttp.js";

export async function registerMissionRunProductRoutes(app: FastifyInstance): Promise<void> {
  app.post(PRODUCT_API_ROUTES.missionRun.path, async (request, reply) => {
    const requestId = resolveProductRequestId(request.id);
    const response = executeMissionRun(request.body, requestId);
    return sendProductResponse(reply, response);
  });
}
