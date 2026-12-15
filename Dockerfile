# Production deps get their own install instead of an npm prune after the build. Prune renames
# folders from earlier layers, which overlayfs without redirect_dir turns into full copies.
# deps and build only produce JavaScript, so they run natively on the build machine and only the runtime
# stage is emulated for another platform. A production dependency with a native addon would break that.
FROM --platform=$BUILDPLATFORM node:26-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS deps

WORKDIR /app
COPY package.json package-lock.json ./
# The web workspace is left out, its bundle is built in the next stage.
RUN npm ci --omit=dev --workspaces=false --ignore-scripts --no-audit --no-fund

FROM --platform=$BUILDPLATFORM node:26-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS build

WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY web/package.json ./web/
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY . .
RUN npm run compile

FROM node:26-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS runtime

WORKDIR /app
# npm is never used at runtime, and its bundled dependencies only add advisories to the image.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates libstdc++6 iputils-ping \
  && rm -rf /var/lib/apt/lists/* /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
  && mkdir -p /data \
  && chown node:node /data

ENV NODE_ENV=production
ENV SKYSPEAK_DATA_DIR=/data

COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/web/dist ./web/dist

USER node
VOLUME ["/data"]
# Documentation only: the port is SKYSPEAK_PORT (3040 in .env.example).
EXPOSE 3040/tcp 39087/udp 40000-40099/udp
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["sh", "-c", "if [ \"$SKYSPEAK_MODE\" = \"relay\" ]; then node -e \"process.exit(0)\"; else node -e \"fetch('http://127.0.0.1:'+process.env.SKYSPEAK_PORT+'/health').then(r => { if (!r.ok) process.exit(1) }).catch(() => process.exit(1))\"; fi"]

CMD ["node", "dist/index.js"]
