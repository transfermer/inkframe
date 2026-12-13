# INKFRAME — self-host image (Node + SQLite + local disk). Same codebase as the Workers build.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY apps/web/package.json apps/web/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile

FROM deps AS build
# UI language of this image, fixed at build time: en (default) or zh-Hant.
#   docker build --build-arg INKFRAME_LOCALE=zh-Hant .
ARG INKFRAME_LOCALE=en
COPY . .
ENV INKFRAME_TARGET=node NEXT_TELEMETRY_DISABLED=1 INKFRAME_LOCALE=${INKFRAME_LOCALE}
RUN pnpm --filter @inkframe/web build

FROM node:22-bookworm-slim AS run
WORKDIR /app
ARG INKFRAME_LOCALE=en
# Informational only at runtime: the language is compiled in (changing it needs a rebuild).
ENV INKFRAME_LOCALE=${INKFRAME_LOCALE} \
    NODE_ENV=production \
    INKFRAME_TARGET=node \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    DATABASE_PATH=/data/inkframe.db \
    LOCAL_STORAGE_DIR=/data/uploads \
    MIGRATIONS_DIR=/app/migrations \
    STORAGE_DRIVER=local
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/migrations ./migrations
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME /data
EXPOSE 3000
# Migrations run automatically on first DB access (INKFRAME_AUTO_MIGRATE=0 to disable).
CMD ["node", "apps/web/server.js"]
