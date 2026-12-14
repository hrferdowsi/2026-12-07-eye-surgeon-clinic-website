# Production image (architecture section 9): Node 26, the built output, production dependencies
# only, a non-root user. Build from product/: docker build -f deploy/Dockerfile -t clinic .
# Nothing here is pushed to a registry; the user decides where it runs.

FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY web/package.json web/
COPY backend/package.json backend/
RUN npm ci --no-audit --no-fund
COPY . .
# The release check (R5, R14) runs before a real release; the build itself uses SITE_CONFIG.
ARG SITE_CONFIG=config/site.yaml
ENV SITE_CONFIG=${SITE_CONFIG}
# 1 builds the service worker that removes itself, 0 or empty the normal one (RUNNING.md).
ARG SW_KILL=
ENV SW_KILL=${SW_KILL}
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:26-bookworm-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    OUT_DIR=/app/out \
    DATABASE_PATH=/data/clinic.db \
    BACKUP_DIR=/data/backups \
    LOG_LEVEL=info
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/shared/package.json shared/
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/web/package.json web/
COPY --from=build /app/web/dist web/dist
COPY --from=build /app/backend/package.json backend/
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/migrations backend/migrations
COPY --from=build /app/out ./out
# The data directory is the one volume: the database and its backups (section 4).
RUN mkdir -m 0700 /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "backend/dist/main.js"]
