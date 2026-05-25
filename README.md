# ModuBot AI

Browser-based robotics training lab for a small modular robot.

The current MVP lets a user place a 2D target, run the latest AI policy once, then start a live multi-attempt training session. Each training attempt is simulated, scored, and can submit experience to the local AI controller to update the policy.

## What Is Built

- 2D Mission Lab with click-to-place target
- Run vs Train product flow
- Run = inference only, no policy update
- Train = live learning session with attempt budget, batches, progress, best-so-far, and policy updates
- Attempt Explorer with paths, instruction phases, module commands, telemetry summary, and recovery evidence
- Fastify API, Next.js web app, TypeScript packages for domain/DSL/compiler/sim/training
- Optional Python/PyTorch local AI controller through Docker Compose

## Quick Start

Install dependencies:

```bash
pnpm install
```

Build and test:

```bash
pnpm build
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check
```

Run web + API locally with Docker:

```bash
docker compose -f infra/docker-compose.local.yml up --build -d api web
```

Open:

- Web: [http://localhost:3000](http://localhost:3000)
- API health: [http://localhost:4000/health](http://localhost:4000/health)

Optional AI controller:

```bash
docker compose -f infra/docker-compose.local.yml --profile ai-lab up --build -d controller
```

## Main Commands

```bash
pnpm dev          # dev mode
pnpm build        # monorepo production build
pnpm test         # all tests
pnpm lint         # eslint
pnpm typecheck    # TypeScript checks
pnpm format:check # Prettier check
```

Docker smoke checks:

```bash
pnpm docker:smoke
pnpm docker:smoke:ai-lab
pnpm docker:smoke:learning
```

## Repository Layout

```text
apps/
  api/        Fastify product API
  web/        Next.js Mission Lab UI
packages/
  domain/     shared domain schemas and 2D target model
  dsl/        module command DSL and validation
  compiler/   mission parser/compiler
  sim/        deterministic simulation
  training/   scoring, patching, learning evidence
services/
  controller/ optional local AI controller
docs/
  reports/    epic completion reports
infra/
  docker-compose.local.yml
```

## Status

EPIC-10 is complete: AI-only 2D Mission Lab, Run/Train semantics, live training sessions, phase-aware recovery, and Attempt Explorer are implemented.

Next planned area: Goal Sensor / Camera Observation.
