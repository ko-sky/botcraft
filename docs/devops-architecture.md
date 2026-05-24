# ModuBot AI — DevOps Architecture

> **EPIC-00.11** · Docker-first local AI lab · Last updated: 2026-05-23

## Overview

ModuBot AI is designed as a **Docker-first** project from day one. Local development and demo environments run via **Docker Compose**, providing a reproducible "local AI lab" with web UI, API backend, workflow automation (n8n), local LLM runtime (Ollama), and persistent volumes.

EPIC-00 provides the skeleton only. Full service builds activate in EPIC-01.

## MVP Bootstrap: AI Services Are Optional

**n8n and Ollama are not required for the basic MVP demo.**

With `LLM_PROVIDER=mock` (the default in `infra/env/.env.example`), the stack runs without local models or workflow automation:

| Mode                  | Required services                             | AI services                    |
| --------------------- | --------------------------------------------- | ------------------------------ |
| **MVP baseline**      | `web`, `api`                                  | None — rule-based/mock parser  |
| **Full local AI lab** | `web`, `api`, `n8n`, `n8n-postgres`, `ollama` | Optional enhancement (post-MVP EPIC-14) |

Minimum local run after EPIC-01:

```bash
LLM_PROVIDER=mock pnpm dev
# or: docker compose up web api only (n8n/ollama profiles optional)
```

Parse → compile → simulate → score must succeed with mock parser and no GPU. n8n/Ollama add natural-language parsing and critique workflows later; they must never block core pipeline development.

## Local Development Architecture

```
Developer Machine
       │
       ▼
Docker Compose (modubot-ai-local)
       │
       ├── web              :3000   Browser UI (Training Lab)
       ├── api              :4000   Backend — source of truth
       ├── n8n              :5678   LLM workflow orchestration
       ├── n8n-postgres     :5432   n8n persistence (internal)
       ├── ollama           :11434  Local model runtime
       └── shared volumes            n8n data, postgres, models
```

All services attach to a **shared bridge network** (`modubot-net`) for internal DNS resolution (e.g. `http://ollama:11434`, `http://n8n:5678`).

## Service Model

### web

|              |                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------- |
| **Purpose**  | Browser UI for ModuBot Training Lab                                                       |
| **Talks to** | `api` only (public HTTP)                                                                  |
| **Port**     | `3000`                                                                                    |
| **Status**   | TODO — commented in compose until EPIC-01; Dockerfiles added in EPIC-01, then uncommented |

The web app never calls Ollama or n8n directly. All AI and simulation flows go through the API.

---

### api

|              |                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------- |
| **Purpose**  | Backend: schemas, validation, compiler, simulation, scoring, optimizer                    |
| **Talks to** | `n8n` (webhooks), `ollama` (optional direct fallback)                                     |
| **Port**     | `4000`                                                                                    |
| **Status**   | TODO — commented in compose until EPIC-01; Dockerfiles added in EPIC-01, then uncommented |

**The ModuBot API is the source of truth** for:

- Domain schemas (Zod)
- Static script validation
- Simulation execution
- Scoring and training loop logic
- Persisting run history _(future)_

---

### n8n

|              |                                                           |
| ------------ | --------------------------------------------------------- |
| **Purpose**  | LLM workflow orchestration — prompts, multi-step AI flows |
| **Talks to** | `api` (callbacks), `ollama` (inference)                   |
| **Port**     | `5678`                                                    |
| **Status**   | Active in EPIC-00 skeleton                                |

n8n is **not** the simulation runtime. It orchestrates AI tasks around the core system.

---

### n8n-postgres

|              |                                                                      |
| ------------ | -------------------------------------------------------------------- |
| **Purpose**  | Persistent storage for n8n workflows, credentials, execution history |
| **Talks to** | `n8n` only                                                           |
| **Port**     | Internal only                                                        |
| **Status**   | Active in EPIC-00 skeleton                                           |

Optional for minimal demos (n8n supports SQLite), but PostgreSQL is the recommended default for workflow durability.

---

### ollama

|              |                            |
| ------------ | -------------------------- |
| **Purpose**  | Local LLM model runtime    |
| **Talks to** | `api`, `n8n`               |
| **Port**     | `11434`                    |
| **Status**   | Active in EPIC-00 skeleton |

Uses official `ollama/ollama` Docker image. Models stored in persistent volume `ollama_data`.

---

## Internal Service Communication

```
┌──────────┐  HTTP   ┌──────────┐  webhook  ┌──────────┐  HTTP   ┌──────────┐
│   web    │────────▶│   api    │──────────▶│   n8n    │────────▶│  ollama  │
└──────────┘         └────┬─────┘           └──────────┘         └──────────┘
                          │
                          ├──────────────────▶ controller (PyTorch, EPIC-08)
                          │
                          │ in-process / packages
                          ▼
                   sim · validate · score · training
```

| Flow                 | Path                                                        |
| -------------------- | ----------------------------------------------------------- |
| Parse mission (mock) | web → api → rule-based/mock parser _(default MVP)_          |
| Parse mission (AI)   | web → api → n8n → ollama → n8n → api (validate) _(post-MVP EPIC-14)_ |
| Simulate             | web → api → sim package (no n8n)                            |
| Train (Level A)      | web → api → `POST /training/run` _(EPIC-07 — DONE)_         |
| Train (Level B)      | web → api → controller service → validate → sim _(EPIC-08)_ |
| Critique             | web → api → n8n → ollama _(EPIC-14 post-MVP)_ — rationale only       |

Internal URLs use Docker service names (`http://api:4000`, not `localhost`) inside the compose network.

## Environment Variables

Configuration lives in `infra/env/.env.example`. Copy to `.env.local` (gitignored) for local overrides.

Key groups:

| Group    | Variables                                         |
| -------- | ------------------------------------------------- |
| App      | `NODE_ENV`, `WEB_PORT`, `API_PORT`                |
| API URLs | `API_BASE_URL`, `NEXT_PUBLIC_API_URL`             |
| LLM      | `LLM_PROVIDER`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL` |
| n8n      | `N8N_BASE_URL`, webhook URLs                      |
| Security | `LOCAL_DEV_ONLY`, `N8N_BASIC_AUTH_ACTIVE`         |

> **Never commit real secrets.** Use `.env.local` or Docker secrets for production later.

See [infra/env/.env.example](../infra/env/.env.example).

## Persistent Volumes

| Volume              | Mount                      | Purpose                    |
| ------------------- | -------------------------- | -------------------------- |
| `n8n_data`          | `/home/node/.n8n`          | n8n config and local state |
| `n8n_postgres_data` | `/var/lib/postgresql/data` | Workflow DB                |
| `ollama_data`       | `/root/.ollama`            | Downloaded models          |

Volumes survive `docker compose down`. Use `docker compose down -v` only when intentionally wiping data.

## Local LLM Runtime

Ollama runs as a container with API on port `11434`. Recommended models: `qwen3-coder-next` (preferred) or `qwen3` — configurable via `OLLAMA_MODEL`.

**Trainable controller** _(EPIC-08)_: separate Python/PyTorch service; not part of Ollama. See [ai-architecture.md](./ai-architecture.md).

GPU support: optional NVIDIA device reservation commented in compose file.

Details: [local-llm-strategy.md](./local-llm-strategy.md).

## n8n Workflow Automation

Exported workflows live in `infra/n8n/workflows/`. n8n mounts this folder for import/reference.

Workflow list: [n8n-integration.md](./n8n-integration.md).

## Security Boundaries

### Rule: n8n cannot bypass API validation

```
n8n output → ALWAYS untrusted → API Zod validation → then use
```

| Allowed                            | Forbidden                               |
| ---------------------------------- | --------------------------------------- |
| n8n suggests `MissionIntent` draft | n8n executes motor commands             |
| n8n critiques failed runs          | n8n writes directly to simulation state |
| n8n generates human-readable text  | n8n skips static validator              |
| API calls n8n webhooks             | Browser calls n8n directly              |

### Local-Only Development Mode

`LOCAL_DEV_ONLY=true` signals:

- No cloud LLM by default
- n8n and Ollama bound to localhost ports
- No authentication required on API in early epics _(harden before public deploy)_

## Future Deployment Strategy

EPIC-00 targets **local portfolio demo only**. Future phases may include:

| Phase      | Approach                                                       |
| ---------- | -------------------------------------------------------------- |
| Demo       | Single-machine Docker Compose                                  |
| Staging    | Compose on VPS with TLS reverse proxy                          |
| Production | Separate web/api containers, managed Postgres, secrets manager |

Cloud LLM provider (`LLM_PROVIDER=cloud_later`) reserved for optional future use—not MVP.

Deployment details deferred to EPIC-12.

## Quick Start _(after EPIC-01)_

**MVP (no AI):**

```bash
cp infra/env/.env.example infra/env/.env.local
# Ensure LLM_PROVIDER=mock
docker compose -f infra/docker-compose.local.yml up -d web api
# Open http://localhost:3000 (web), http://localhost:4000 (api)
```

**Full local AI lab (optional — includes controller + n8n + Ollama):**

```bash
# Controller only (local_ai training):
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d controller api web
pnpm docker:smoke:ai-lab

# Full ai-lab (n8n, Postgres, Ollama, controller):
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d
docker exec <ollama-container> ollama pull qwen3-coder-next  # or: ollama pull qwen3
# Open http://localhost:5678 (n8n), http://localhost:11434 (ollama), http://localhost:8081 (controller health)
```

Controller policy checkpoints persist in Docker volume `controller_policy_data` (not committed). See [services/controller/README.md](../services/controller/README.md).

## Related Documents

- [ai-architecture.md](./ai-architecture.md) — two-layer AI and controller service
- [infra/docker-compose.local.yml](../infra/docker-compose.local.yml)
- [local-llm-strategy.md](./local-llm-strategy.md)
- [n8n-integration.md](./n8n-integration.md)
- [development-plan.md](./development-plan.md)
