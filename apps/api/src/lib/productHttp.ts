import type { FastifyReply } from "fastify";

import {
  createProductRequestId,
  getHttpStatusForProductError,
  type ProductResponse,
} from "../contracts/index.js";

export function resolveProductRequestId(fastifyRequestId: string | undefined): string {
  if (fastifyRequestId !== undefined && fastifyRequestId.length > 0) {
    return fastifyRequestId;
  }

  return createProductRequestId();
}

export function sendProductResponse<T>(reply: FastifyReply, response: ProductResponse<T>) {
  if (response.ok) {
    return reply.status(200).send(response);
  }

  return reply.status(getHttpStatusForProductError(response.error.code)).send(response);
}
