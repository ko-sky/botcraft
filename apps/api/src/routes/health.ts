import { MODUBOT_APP_NAME, MODUBOT_MVP_NAME } from "@modubot/shared";
import type { FastifyInstance } from "fastify";

export async function registerHealthRoutes(app: FastifyInstance): Promise<void> {
  app.get("/health", async () => ({
    status: "ok",
    service: "modubot-api",
    appName: MODUBOT_APP_NAME,
    mvp: MODUBOT_MVP_NAME,
  }));
}
