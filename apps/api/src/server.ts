import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";

import type { Env } from "./config/env.js";
import { registerCompilerRoutes } from "./routes/compiler.js";
import { registerDomainRoutes } from "./routes/domain.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerMissionProductRoutes } from "./routes/mission.js";
import { registerMissionRunProductRoutes } from "./routes/missionRun.js";
import { registerScriptProductRoutes } from "./routes/script.js";
import { registerSimulationRoutes } from "./routes/simulation.js";
import { registerSimulationRunProductRoutes } from "./routes/simulationRun.js";

import { registerTrainingRunProductRoutes } from "./routes/trainingRun.js";
import { registerAiProductRoutes } from "./routes/ai.js";

export async function buildServer(env: Env): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.NODE_ENV === "development",
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN,
  });

  await registerHealthRoutes(app);
  await registerDomainRoutes(app);
  await registerSimulationRoutes(app);
  await registerCompilerRoutes(app);
  await registerMissionProductRoutes(app);
  await registerMissionRunProductRoutes(app);
  await registerScriptProductRoutes(app);
  await registerSimulationRunProductRoutes(app);
  await registerTrainingRunProductRoutes(app, env);
  await registerAiProductRoutes(app, env);

  return app;
}
