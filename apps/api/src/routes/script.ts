import type { FastifyInstance } from "fastify";

import { PRODUCT_API_ROUTES } from "../contracts/productApi.js";
import { executeScriptCompile } from "../handlers/scriptCompile.js";
import { resolveProductRequestId, sendProductResponse } from "../lib/productHttp.js";

export async function registerScriptProductRoutes(app: FastifyInstance): Promise<void> {
  app.post(PRODUCT_API_ROUTES.scriptCompile.path, async (request, reply) => {
    const requestId = resolveProductRequestId(request.id);
    const response = executeScriptCompile(request.body, requestId);
    return sendProductResponse(reply, response);
  });
}
