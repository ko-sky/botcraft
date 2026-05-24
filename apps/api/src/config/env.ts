import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().url().default("http://localhost:3000"),
  LLM_PROVIDER: z.enum(["mock", "ollama", "n8n", "cloud_later"]).default("mock"),
  /** Optional local AI controller base URL — not required for API startup. */
  LOCAL_AI_CONTROLLER_URL: z.string().url().optional(),
  LOCAL_AI_CONTROLLER_TIMEOUT_MS: z.coerce.number().int().positive().default(5_000),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(input: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(input);
}
