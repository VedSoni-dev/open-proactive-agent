# Open Proactive Agent server + the web app (PWA), in one image.
# Build from the repo root:  docker build -f deploy/Dockerfile -t open-proactive-agent .
FROM node:24-slim AS web
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages ./packages
COPY app ./app
COPY server/package.json ./server/
RUN npm ci --workspace app --include-workspace-root=false
ARG OPA_DEFAULT_URL=
RUN cd app && CI=1 npx expo export --platform web --output-dir dist

FROM node:24-slim
# The docker CLI lets the server start per-user cloud computers (COMPUTER_DRIVER=docker).
RUN apt-get update && apt-get install -y --no-install-recommends docker.io ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
COPY package.json package-lock.json ./
COPY packages ./packages
COPY server ./server
RUN npm ci --workspace server --include-workspace-root=false --omit=dev
COPY --from=web /src/app/dist ./app/dist
WORKDIR /srv/server
ENV NODE_ENV=production DATA_DIR=/data WEB_APP_DIR=/srv/app/dist PORT=8787
VOLUME /data
EXPOSE 8787
CMD ["node", "src/index.ts"]
