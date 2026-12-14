# 8. Deploy

Outpost is one Node process plus a SQLite file. A small VM (2 vCPU, 4 GB; more if you enable cloud computers: roughly +1–2 GB per *concurrently active* person) runs a department comfortably. Inference is the expensive part, and that lives on your gateway.

## Docker Compose (recommended)

On a Linux VM with Docker:

```bash
git clone https://github.com/VedSoni-dev/open-proactive-agent.git outpost && cd outpost
cp .env.example .env            # set PUBLIC_URL, inference, sign-in; DEV_AUTH off
docker compose build
docker compose up -d
docker compose logs -f outpost
```

The image contains the server and the web app. Data is in the `outpost-data` volume. Add `--profile local-ai` for Ollama or `--profile search` for SearXNG.

For the cloud computer, also build its image on the same host: `docker build -t outpost-computer:latest deploy/computer`, set `COMPUTER_DRIVER=docker`, and keep the Docker socket mount in `docker-compose.yml` (read [guide 6](06-cloud-computer.md) first).

For MCP, mount your file: uncomment `./mcp.json:/srv/mcp.json:ro` and set `MCP_CONFIG=/srv/mcp.json`.

## HTTPS

The app requires HTTPS for anything but local development. Pick one:

- **Cloudflare Tunnel**: no open ports, and you get Access for free ([guide 3](03-auth.md#cloudflare-access-and-warp)).
- **Caddy** in front: `agents.example.edu { reverse_proxy localhost:8787 }` gets certificates automatically.
- Your org's existing load balancer / ingress.

Server-Sent Events (`/api/events`) must not be buffered: with nginx, set `proxy_buffering off;` for that path.

## Without Docker

```bash
npm ci --workspace server --include-workspace-root=false --omit=dev
npm run export:web -w app
cd server && NODE_ENV=production node --env-file=../.env src/index.ts
```
Run it under systemd (`Restart=always`) or your process manager.

## Kubernetes

The server is a single-replica Deployment with a PersistentVolumeClaim for `DATA_DIR`, and config from a Secret. Keep `replicas: 1` (SQLite, in-process scheduler and event bus). Disable the Docker computer driver there; a Kubernetes driver that creates one pod per person is on the [roadmap](roadmap.md).

## Backups and upgrades

- Everything durable is in `DATA_DIR/outpost.db` (plus per-person `/workspace` volumes if you use computers). Back up with `sqlite3 outpost.db ".backup '/backups/outpost-$(date +%F).db'"`. It is safe while running.
- Upgrades: `git pull && docker compose build && docker compose up -d`. Runs that were in flight are re-queued on startup; approvals waiting for people keep waiting.

## Operating it

- `GET /health` for uptime checks.
- Logs go to stdout. Failed runs are also in each person's feed.
- To see who uses it: `sqlite3 outpost.db "select email, created_at from users"`.

## Checklist

- [ ] HTTPS on `PUBLIC_URL`, and the app connects to it
- [ ] `NODE_ENV=production`, `DEV_AUTH` unset
- [ ] Nightly database backup, tested restore
- [ ] SSE works through your proxy (live updates in the app without pulling to refresh)

Next: [security & privacy](09-security.md).
