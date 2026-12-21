# syntax=docker/dockerfile:1
# Backend LOCAL completo (produção é Cloudflare Workers + D1 + R2).
# Roda a API Node local (src/local/server.ts) com PostgreSQL do compose
# (DATABASE_URL) ou SQLite em arquivo, e arquivos em pasta/volume.

# --- Etapa 1: dependências (cacheável) ---
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/regras/package.json packages/regras/package.json
RUN npm ci --ignore-scripts

# --- Etapa 2: runtime ---
FROM node:22-alpine AS runtime
ENV NODE_ENV=development
WORKDIR /app
RUN apk add --no-cache wget
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY apps/api ./apps/api
COPY packages ./packages
COPY scripts ./scripts
RUN mkdir -p apps/web/dist apps/api/arquivos-locais apps/api/dados-locais \
 && chown -R node:node /app
USER node
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
# Aplica migrations (Postgres/SQLite) e sobe a API local na porta 8787.
CMD ["node", "--import", "tsx", "apps/api/src/local/server.ts"]
