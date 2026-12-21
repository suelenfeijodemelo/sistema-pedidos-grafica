# syntax=docker/dockerfile:1
# Frontend para DESENVOLVIMENTO LOCAL com Docker (produção é Cloudflare).
# Etapa 1 compila o React; etapa 2 serve só os arquivos prontos no nginx.

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/regras/package.json packages/regras/package.json
RUN npm ci --ignore-scripts
COPY apps/web ./apps/web
COPY packages ./packages
RUN npm run build --workspace=@cardgraf/web

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1/ || exit 1
