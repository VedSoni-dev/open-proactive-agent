# 9. Security & privacy

## What goes where

| Data | Stored | Sent to |
|---|---|---|
| Messages, threads, feed, memories, routines | `opa.db` on your server | Your inference endpoint (as context) |
| Files the agent creates | The person's `/workspace` volume | Inference, when the agent reads them |
| Web pages fetched | Not stored, except in the thread | Inference |
| MCP tool arguments/results | In the thread | The MCP server; inference |
| Session tokens | Hashed (SHA-256) in the db; Keychain/Keystore on the phone | — |
| Push notifications | — | Expo → APNs/FCM. Generic text only with `PUSH_PRIVACY=minimal` |

There is no telemetry, no analytics and no call to any service you didn't configure.

## Threat model and defences

**Someone who isn't allowed signs in.** Sign-in only through your IdP or proxy; `ALLOWED_EMAIL_DOMAINS`; IdP group assignment; ID token signature, issuer, audience and expiry are verified; proxy headers need a verified JWT (Cloudflare) or a shared secret/loopback (header mode).

**One person reads another's data.** Every query is scoped to the signed-in user id; there's a test for it. Cloud computers are separate containers and volumes. **Exception:** MCP servers share one credential for the deployment ([guide 4](04-agent-and-tools.md)).

**Prompt injection** (a web page or email tells the agent to exfiltrate data or take an action). Content is framed as data in the system prompt; anything with side effects needs a human approval card that shows what will happen; `web_fetch` can't reach private networks; the computer is sandboxed. Residual risk: an injected agent can still *read* anything its tools can read and put it in a URL it fetches. Restrict the computer's network egress and keep MCP credentials narrow.

**The agent's computer is used to attack your network.** Set `COMPUTER_NETWORK` to a network without access to internal ranges or cloud metadata; use gVisor.

**The server host is compromised.** It holds inference keys, MCP credentials and everyone's history. Dedicated host, disk encryption, patching, minimal SSH access, backups encrypted.

**A phone is lost.** It holds a session token, not credentials. Revoke by deleting the person's sessions; optional Face ID lock in the app.

## Hardening checklist

- [ ] `NODE_ENV=production`, `DEV_AUTH` unset
- [ ] HTTPS only; origin reachable only through your proxy/tunnel
- [ ] `ALLOWED_EMAIL_DOMAINS` and IdP assignment rules
- [ ] Inference endpoint approved for the data classification people will use
- [ ] `PUSH_PRIVACY=minimal` unless notifications may contain data
- [ ] `COMPUTER_RUNTIME=runsc` and an egress-restricted `COMPUTER_NETWORK`, or the computer off
- [ ] MCP: least-privilege service credentials; side-effect tools not set to `approval: "never"`
- [ ] `SESSION_DAYS` matches your offboarding policy
- [ ] Encrypted backups of `opa.db`
- [ ] `ORG_INSTRUCTIONS` states your data-handling rules

## Regulated data

Open Proactive Agent is infrastructure, not a compliance certification. Whether you can use it for health records (HIPAA), student records (FERPA) or other regulated data depends on where you host it, which inference endpoint you use and its agreements, who can access the server, and your org's policies. Talk to your security and compliance office before putting regulated data in.
