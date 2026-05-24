import type { FastifyInstance } from "fastify";

import { PRODUCT_API_ROUTES } from "../contracts/productApi.js";
import { executeSimulationRun } from "../handlers/simulationRun.js";
import { resolveProductRequestId, sendProductResponse } from "../lib/productHttp.js";

export async function registerSimulationRunProductRoutes(app: FastifyInstance): Promise<void> {
  app.post(PRODUCT_API_ROUTES.simulationRun.path, async (request, reply) => {
    const requestId = resolveProductRequestId(request.id);
    const response = executeSimulationRun(request.body, requestId);
    return sendProductResponse(reply, response);
  });
}
