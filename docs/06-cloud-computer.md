# 6. The cloud computer

Each person's agent can have its own isolated Linux machine: a Docker container with a persistent `/workspace`, a shell, Python, Node, git, pandoc, PDF tools, and a headless Chromium. The agent uses it to download and analyze data, convert documents, write code, and browse sites that need JavaScript. From the app's **Computer** tab people see the latest browser screenshot, the files, and every command the agent ran.

## Turn it on

```bash
npm run computer:build -w server       # builds opa-computer:latest from deploy/computer/Dockerfile
```

```bash
COMPUTER_DRIVER=docker
COMPUTER_MEMORY=2g
COMPUTER_CPUS=1
```

Restart the server. The computer tools appear for the agent; containers start on first use (`opa-computer-<user id>`) and stop after `COMPUTER_IDLE_MINUTES` (default 30) idle. `/workspace` lives in a named volume per person and survives restarts.

## Isolation

Each container runs as an unprivileged user with all Linux capabilities dropped, `no-new-privileges`, a PID limit, and memory/CPU limits. Commands go to `docker exec` as an argument list, never through a host shell. File APIs only accept paths inside `/workspace`.

That's reasonable isolation for trusted colleagues. For anything stronger:

- **gVisor:** install `runsc` on the host and set `COMPUTER_RUNTIME=runsc`. Each container gets a user-space kernel, which makes container escapes much harder. Recommended for any shared deployment.
- **Kata Containers / Firecracker:** set `COMPUTER_RUNTIME` to the runtime name for VM-level isolation.
- **Network egress:** by default containers can reach the internet *and* your internal network. Create a Docker network with egress rules (or attach a proxy) and set `COMPUTER_NETWORK=<that network>`. At minimum block your internal ranges and cloud metadata (`169.254.169.254`).

## The Docker socket

The server starts containers through the Docker socket. **Access to the Docker socket is root on that host.** So:

- Run Open Proactive Agent on a host (or VM) dedicated to it.
- Don't expose the Docker API over TCP.
- Prefer rootless Docker or Podman's Docker-compatible socket where you can.

If that's not acceptable in your environment, leave `COMPUTER_DRIVER=none`. Everything else works without it. A Kubernetes driver (one pod per person) is on the [roadmap](roadmap.md); the driver is one file (`server/src/computer/docker.ts`) with a small surface: `ensure`, `run`, `read`, `write`, `list`, `browse`.

## Customizing the image

Add what your people need to `deploy/computer/Dockerfile`: R, LaTeX, a site license CLI, your org's CA certificate, common datasets. Rebuild, and new containers use it (`docker rm -f` existing ones to upgrade them; volumes are kept).

Next: [the mobile app](07-mobile-app.md).
