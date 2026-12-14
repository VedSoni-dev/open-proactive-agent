# Open Proactive Agent

**Your organization's own AI agent. One open-source platform, many private deployments, one app.**

Open Proactive Agent is an AI agent you run on your own infrastructure: a university, a hospital, a company, a lab, or just you.
People talk to it from an iPhone, Android or web app. It works in the background on its own cloud computer, posts what it finds to a feed, and asks before it does anything that matters.

- **Delegate.** "Read these 4 papers and give me a comparison table." It works on the server, not your phone.
- **Proactive feed.** Routines run on a schedule and post findings, finished tasks, reminders and deadlines.
- **Approvals.** Sending, posting, changing things: the agent pauses and your phone buzzes. Approve or deny with a note.
- **Cloud computer.** Each person gets an isolated Linux container with a shell, Python and a headless browser. You can see its screenshots, files and commands from the app.
- **Your inference.** Any OpenAI-compatible endpoint (vLLM, Ollama, LiteLLM, Azure OpenAI, a campus AI gateway) or the Anthropic Messages API.
- **Your login.** OpenID Connect SSO (Entra ID, Okta, Google Workspace, Keycloak, Shibboleth through a bridge), Cloudflare Access / WARP, or any identity-aware proxy.
- **Your tools.** Plug in Slack, Drive, Canvas, Jira, GitHub, databases... through MCP servers.
- **One app for everyone.** People scan a QR code or type their org's URL. The same app connects to any Open Proactive Agent deployment. Or brand your own build and lock it to your org.

```
 ┌──────── phone / browser ─────────┐          ┌────────────── your infrastructure ──────────────┐
 │ the app (iOS · Android · PWA)    │  HTTPS   │ the agent server                                │
 │ feed · chat · approvals          │◄────────►│ sign-in · agent loop · routines · push          │
 │ no model, only a session token   │   SSE    │     │              │               │            │
 └──────────────────────────────────┘          │     ▼              ▼               ▼            │
                ▲                              │ your AI       MCP servers     per-person        │
                │                              │ gateway       (Slack, Drive)  sandbox           │
                └──── push (APNs / FCM) ◄──────│                                                 │
                                               └─────────────────────────────────────────────────┘
```

The phone never runs the model and never holds org credentials. The agent runs server-side, so it keeps working when the app is closed (a PWA can't do background work on iOS, so this is the only design that works).

## Try it in 5 minutes

Requires Node 22.18+ (Node 24 recommended). No build step: the server runs TypeScript directly.

```bash
git clone https://github.com/VedSoni-dev/open-proactive-agent.git && cd open-proactive-agent
npm install
cp .env.example .env          # defaults: dev sign-in, Ollama on localhost
```

Point it at a model. Either run [Ollama](https://ollama.com) locally (`ollama pull qwen3:14b`), or edit `.env`:

```bash
INFERENCE_PROVIDER=openai
INFERENCE_BASE_URL=https://your-gateway.example.edu/v1
INFERENCE_API_KEY=...
INFERENCE_MODEL=...
```

Start the server and the app:

```bash
npm run dev            # server on http://localhost:8787
npm run app            # Expo: press w for web, i for iOS Simulator, a for Android, or scan with Expo Go
```

In the app, enter `http://localhost:8787` (or your LAN IP from a phone), choose **Developer sign-in**, and ask it something.
Open `http://localhost:8787/join` for the QR code your users will scan.

## The walkthrough

Read these in order the first time. Each is short and ends with a checklist.

| # | Guide | You'll do |
|---|---|---|
| 1 | [Quickstart](docs/01-quickstart.md) | Run it locally, understand the pieces |
| 2 | [Connect your inference](docs/02-inference.md) | Point it at your gateway, vLLM, Ollama, Azure, Bedrock, Anthropic… |
| 3 | [Sign-in: SSO, Cloudflare, proxies](docs/03-auth.md) | Entra ID, Okta, Google, Shibboleth, Cloudflare Access + WARP, Tailscale |
| 4 | [The agent and its tools](docs/04-agent-and-tools.md) | How the loop works, approvals, MCP integrations, adding a tool |
| 5 | [Proactive routines](docs/05-proactive.md) | Scheduled work, the feed, push |
| 6 | [The cloud computer](docs/06-cloud-computer.md) | Per-user sandboxes, gVisor, network rules |
| 7 | [The mobile app](docs/07-mobile-app.md) | Build for iOS and Android, TestFlight, Play, white-labeling, push |
| 8 | [Deploy](docs/08-deploy.md) | Docker Compose, a VM, Kubernetes notes, backups |
| 9 | [Security & privacy](docs/09-security.md) | Threat model, what goes where, hardening checklist |

## Repository layout

```
packages/protocol/   Wire types shared by server and app (the API contract)
server/              Agent server: Node + Hono + SQLite (node:sqlite), no build step
  src/inference/     OpenAI-compatible and Anthropic adapters
  src/agent/         Run loop, approvals, tools (core, computer, MCP)
  src/auth/          Sessions, OIDC, Cloudflare Access / trusted-header proxies
  src/computer/      Per-user Docker sandboxes
  src/routines.ts    Scheduled proactive work
  test/              End-to-end API tests with a scripted model
app/                 Expo (React Native) app: iOS, Android and web/PWA from one codebase
  app.config.ts      White-label settings: name, bundle id, scheme, locked URL
deploy/              Server Dockerfile, cloud-computer image, SearXNG config
docs/                The walkthrough
```

## Commands

| Do | Run |
|---|---|
| Server (watch mode) | `npm run dev` |
| App (Expo dev server) | `npm run app` |
| Server tests | `npm test` |
| Typecheck everything | `npm run typecheck` |
| Build the cloud-computer image | `npm run computer:build -w server` |
| Build the web app (PWA) | `npm run export:web -w app` |
| Everything in Docker | `docker compose up -d` |

## Status

This is a working foundation, not a finished product. What's solid: the agent loop, approvals, routines, feed, OIDC and proxy sign-in, MCP tools, the per-user computer, and the app.
Known gaps are listed honestly in each guide and in [docs/roadmap.md](docs/roadmap.md): per-user OAuth to third-party services, direct APNs/FCM push, Postgres, multi-node, streaming tokens.

## License

Apache-2.0. Use it, fork it, deploy it for your org.
