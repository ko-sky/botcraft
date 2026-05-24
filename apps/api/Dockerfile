FROM node:22-alpine AS base

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@10.11.0 --activate

WORKDIR /app

FROM base AS builder

COPY . .

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @modubot/shared build
RUN pnpm --filter @modubot/domain build
RUN pnpm --filter @modubot/dsl build
RUN pnpm --filter @modubot/compiler build
RUN pnpm --filter @modubot/sim build
RUN pnpm --filter @modubot/training build
RUN pnpm --filter @modubot/api build

FROM base AS runner

ENV NODE_ENV=production
ENV API_PORT=4000

WORKDIR /app

COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/packages/sim/package.json ./packages/sim/package.json
COPY --from=builder /app/packages/sim/dist ./packages/sim/dist
COPY --from=builder /app/packages/sim/node_modules ./packages/sim/node_modules
COPY --from=builder /app/packages/dsl/package.json ./packages/dsl/package.json
COPY --from=builder /app/packages/dsl/dist ./packages/dsl/dist
COPY --from=builder /app/packages/dsl/node_modules ./packages/dsl/node_modules
COPY --from=builder /app/packages/compiler/package.json ./packages/compiler/package.json
COPY --from=builder /app/packages/compiler/dist ./packages/compiler/dist
COPY --from=builder /app/packages/compiler/node_modules ./packages/compiler/node_modules
COPY --from=builder /app/packages/training/package.json ./packages/training/package.json
COPY --from=builder /app/packages/training/dist ./packages/training/dist
COPY --from=builder /app/packages/training/node_modules ./packages/training/node_modules
COPY --from=builder /app/packages/domain/package.json ./packages/domain/package.json
COPY --from=builder /app/packages/domain/dist ./packages/domain/dist
COPY --from=builder /app/packages/domain/node_modules ./packages/domain/node_modules
COPY --from=builder /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist

WORKDIR /app/apps/api

EXPOSE 4000

CMD ["node", "dist/index.js"]
