# syntax=docker/dockerfile:1
# Backend para DESENVOLVIMENTO LOCAL com Docker (produção é Cloudflare).
# Roda o mesmo Worker via Wrangler/Miniflare, com D1 e R2 locais em volume.

# --- Etapa 1: dependências (cacheável) ---
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm ci --ignore-scripts

# --- Etapa 2: runtime enxuto ---
FROM node:22-alpine AS runtime
ENV NODE_ENV=development
WORKDIR /app
# Wrangler precisa de algumas libs do sistema no Alpine
RUN apk add --no-cache libc6-compat wget
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY apps/api ./apps/api
# Frontend compilado é servido pelo Worker (binding ASSETS); no compose,
# quem serve a tela é o serviço web (nginx). Aqui basta a pasta existir.
RUN mkdir -p apps/web/dist apps/api/.wrangler/state \
 && chown -R node:node /app
USER node
WORKDIR /app/apps/api
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1
# Aplica as migrations versionadas (V1__, V2__...) e sobe a API local.
# O Wrangler lê segredos locais do .dev.vars: geramos a partir do ambiente.
CMD ["sh", "-c", "printf 'JWT_SECRET=%s\n' \"$JWT_SECRET\" > .dev.vars && npx wrangler d1 migrations apply cardgraf-db --local && exec npx wrangler dev --local --ip 0.0.0.0 --port 8787"]
