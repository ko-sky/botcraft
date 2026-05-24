import type { FastifyInstance } from "fastify";

import { PRODUCT_API_ROUTES } from "../contracts/productApi.js";
import { executeMissionParse } from "../handlers/missionParse.js";
import { resolveProductRequestId, sendProductResponse } from "../lib/productHttp.js";

export async function registerMissionProductRoutes(app: FastifyInstance): Promise<void> {
  app.post(PRODUCT_API_ROUTES.missionParse.path, async (request, reply) => {
    const requestId = resolveProductRequestId(request.id);
    const response = executeMissionParse(request.body, requestId);
    return sendProductResponse(reply, response);
  });
}
