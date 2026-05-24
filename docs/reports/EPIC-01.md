# EPIC-01 — Monorepo & Dev Environment

> **Status:** DONE  
> **Streams:** A (tooling) · B (packages) · C1 (API) · C2 (Web + Docker)

## Goal

Bootstrap a TypeScript monorepo with runnable **web + api** skeleton, workspace packages, CI, and Docker Compose MVP baseline (`mock` LLM, no n8n required).

---

## Stream A — Root Tooling (DO-01.1–01.5)

**Status:** DONE

### Delivered

| Artifact                                 | Purpose                                                             |
| ---------------------------------------- | ------------------------------------------------------------------- |
| `package.json`                           | Root scripts: `dev`, `build`, `test`, `lint`, `typecheck`, `format` |
| `pnpm-workspace.yaml`                    | `apps/*`, `packages/*`                                              |
| `turbo.json`                             | Turborepo task graph                                                |
| `tsconfig.base.json`                     | Strict TS + path aliases for `@modubot/*`                           |
| `eslint.config.mjs`                      | Flat ESLint config                                                  |
| `prettier.config.cjs`, `.prettierignore` | Formatting                                                          |
| `.gitignore`                             | Includes `!infra/env/.env.example`                                  |
| `.github/workflows/ci.yml`               | CI without Docker/Ollama/n8n                                        |

### Validation

All root commands pass. Before packages existed, Turbo reported «0 packages» (expected).

---

## Stream B — Core Packages Skeleton

**Status:** DONE

### Packages created

| Package             | Readiness export                           | Tests        |
| ------------------- | ------------------------------------------ | ------------ |
| `@modubot/domain`   | `DOMAIN_PACKAGE_READY`                     | Vitest smoke |
| `@modubot/dsl`      | `DSL_PACKAGE_READY`                        | Vitest smoke |
| `@modubot/sim`      | `SIM_PACKAGE_READY`                        | Vitest smoke |
| `@modubot/training` | `TRAINING_PACKAGE_READY`                   | Vitest smoke |
| `@modubot/shared`   | `SHARED_PACKAGE_READY`, branding constants | Vitest smoke |

Each package: `build` (tsc → `dist/`), `test`, `lint`, `typecheck`, `clean`.

### Decisions

- ESM + `tsc` build per package
- Vitest at repo root (no business logic)
- No cross-package dependencies yet

### Validation

Turbo discovers 5 packages; root `pnpm build/test/lint/typecheck` pass.

---

## Stream C1 — API Skeleton

**Status:** DONE

### Delivered (`apps/api`)

| Component           | Role                                                                  |
| ------------------- | --------------------------------------------------------------------- |
| `buildServer(env)`  | Fastify factory (testable via `inject()`)                             |
| `src/index.ts`      | Listen on `0.0.0.0:API_PORT`                                          |
| `src/config/env.ts` | Zod validation: `NODE_ENV`, `API_PORT`, `CORS_ORIGIN`, `LLM_PROVIDER` |
| `GET /health`       | Returns status + `@modubot/shared` branding                           |
| `@fastify/cors`     | Origin from `CORS_ORIGIN`                                             |

### Decisions

- `paths: {}` in api tsconfig — import `@modubot/shared` via workspace `dist/`, not path aliases
- `LLM_PROVIDER` placeholder only (no LLM logic)
- Dev via `tsx watch`

### Validation

- `pnpm --filter @modubot/api test` — health smoke via `inject()`
- `GET http://localhost:4000/health` → 200

---

## Stream C2 — Web Skeleton + Docker

**Status:** DONE (including offline fix)

### Delivered (`apps/web`)

| Component             | Role                                           |
| --------------------- | ---------------------------------------------- |
| Next.js 15 App Router | Training Lab placeholder page                  |
| `@modubot/shared`     | Header branding in layout/page                 |
| `ApiStatus`           | Client health check → `API: online/offline`    |
| `src/lib/api.ts`      | `fetchHealth()` → `NEXT_PUBLIC_API_URL/health` |
| Minimal CSS           | Engineering lab layout (panels from wireframe) |

### Docker

| File                             | Role                                                           |
| -------------------------------- | -------------------------------------------------------------- |
| `apps/api/Dockerfile`            | pnpm build, production API on :4000                            |
| `apps/web/Dockerfile`            | Next standalone, build arg `NEXT_PUBLIC_API_URL`               |
| `.dockerignore`                  | Excludes `node_modules`, `.next`, etc.                         |
| `infra/docker-compose.local.yml` | **web + api** default; n8n/ollama/postgres in profile `ai-lab` |

### Compose env (MVP)

```
API_PORT=4000
CORS_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:4000
LLM_PROVIDER=mock
```

### Fix: «API: offline» in UI

**Root cause:** single fetch on mount + race at startup (not wrong Docker URL).

**Changes:**

- `ApiStatus` — polling every 3s until online
- `getApiBaseUrl()` — `trim()` + `||` fallback (empty string guard)
- `next.config.ts` — explicit `env.NEXT_PUBLIC_API_URL`
- Compose — API `healthcheck`; web `depends_on: service_healthy`

**Verified:** Playwright — `API: online`, fetch to `http://localhost:4000/health` → 200.

---

## Repository structure after EPIC-01

```
.
├── apps/
│   ├── api/          @modubot/api
│   └── web/          @modubot/web
├── packages/
│   ├── domain/ dsl/ sim/ training/ shared/
├── docs/             EPIC-00 specs + reports/
├── examples/         EPIC-00 fixtures
├── infra/            docker-compose, env, n8n placeholder
└── .github/workflows/ci.yml
```

---

## Validation summary (final)

| Command                                                          | Result                      |
| ---------------------------------------------------------------- | --------------------------- |
| `pnpm install`                                                   | ✅                          |
| `pnpm build`                                                     | ✅ 7 workspaces             |
| `pnpm test`                                                      | ✅                          |
| `pnpm lint`                                                      | ✅                          |
| `pnpm typecheck`                                                 | ✅                          |
| `pnpm format:check`                                              | ✅                          |
| `docker compose -f infra/docker-compose.local.yml up --build -d` | ✅                          |
| `curl http://localhost:4000/health`                              | ✅ 200                      |
| `http://localhost:3000`                                          | ✅ UI shows **API: online** |

---

## Explicitly not implemented

- Domain schemas (Zod), simulation, DSL, compiler, training loop
- Mission/product API routes beyond `/health`
- n8n workflows, Ollama integration
- `apps/web` mission execution UI logic

---

## Follow-up — EPIC-02+

| Epic    | Focus                           |
| ------- | ------------------------------- |
| EPIC-02 | Domain model & Zod schemas      |
| EPIC-03 | Simulation core                 |
| EPIC-04 | Module command DSL              |
| EPIC-05 | Rule-based parser & compiler    |
| EPIC-06 | Simulation Runner API           |
| EPIC-07 | Training loop                   |
| EPIC-08 | Training Lab UI wiring          |
| EPIC-11 | Optional AI parser (n8n/Ollama) |

See [development-plan.md](../development-plan.md).
