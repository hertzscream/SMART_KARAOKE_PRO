# Official Node tag/digest verified against Docker Hub on 2026-12-31.
FROM node:24.18.0-bookworm-slim@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-fund

FROM node:24.18.0-bookworm-slim@sha256:6f7b03f7c2c8e2e784dcf9295400527b9b1270fd37b7e9a7285cf83b6951452d AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 TRUST_PROXY=true YOUTUBE_PROVIDER=mock
ENV DATA_DIR=/var/data/db BACKUP_DIR=/var/data/backups LOG_DIR=/var/data/logs RUNTIME_DIR=/tmp/smart-karaoke
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/migrations ./migrations
COPY --chown=node:node scripts/container-entrypoint.mjs ./scripts/container-entrypoint.mjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=6s --start-period=30s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz',{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
# The entrypoint initializes only the dedicated volume directories, then drops to UID/GID 1000.
ENTRYPOINT ["node", "scripts/container-entrypoint.mjs"]
CMD ["serve"]
