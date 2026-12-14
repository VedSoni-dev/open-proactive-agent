# Roadmap

Contributions welcome. Roughly in priority order:

1. **Per-person OAuth for MCP / integrations.** Each person connects their own Slack, Google, Microsoft 365, Canvas account; tokens stored encrypted per user. Today MCP servers share one deployment credential.
2. **Direct APNs and FCM push** in `server/src/push.ts`, no Expo relay.
3. **Postgres storage** and a shared scheduler/event bus (Redis) for multiple server replicas.
4. **Kubernetes computer driver**: one pod per person, with gVisor RuntimeClass and NetworkPolicies.
5. **Streaming responses** (token-by-token) in chat.
6. **Web push** for the PWA.
7. **Admin console**: users, usage per person, revoke sessions, org-wide routines and tools.
8. **Live view of the computer** (VNC/noVNC stream) in addition to screenshots.
9. **Attachments**: send photos and files from the phone into the agent's workspace.
10. **Per-person usage attribution** forwarded to the inference gateway.
