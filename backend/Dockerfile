# -----------------------------------------------------------------------------
# Stage 1: Build TypeScript NestJS Backend
# -----------------------------------------------------------------------------
FROM node:22-alpine AS builder
WORKDIR /app

RUN corepack enable

# Copy monorepo manifests when built from repo root, or standalone backend package.json
COPY package.json ./
RUN npm install

COPY tsconfig.json nest-cli.json drizzle.config.ts ./
COPY drizzle ./drizzle
COPY src ./src

RUN npm run build && npm prune --omit=dev

# -----------------------------------------------------------------------------
# Stage 2: Lean Non-Root Production Runtime
# -----------------------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0

COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/drizzle ./drizzle
COPY --from=builder --chown=node:node /app/dist ./dist

USER node
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/ready || exit 1

# Automatically ensures pgvector + runs pending Drizzle SQL migrations before accepting traffic
CMD ["sh", "-c", "node dist/db/migrate.js && node dist/main.js"]
