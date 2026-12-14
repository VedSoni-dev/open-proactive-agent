# 3. Sign-in: SSO, Cloudflare Access, WARP, proxies

People sign in with the identity they already have. Open Proactive Agent supports three methods, and you can turn on more than one; the app shows a button for each.

| Method | Use when | Setting |
|---|---|---|
| **OpenID Connect** | Your org has an IdP: Entra ID, Okta, Google Workspace, Keycloak, Auth0, Ping, OneLogin, or Shibboleth/SAML behind a bridge | `OIDC_ISSUER`, `OIDC_CLIENT_ID` |
| **Identity-aware proxy** | The server sits behind Cloudflare Access (incl. WARP), Tailscale, oauth2-proxy, Pomerium, Authelia, Google IAP | `PROXY_AUTH=cloudflare` or `header` |
| **Developer** | Your laptop only | `DEV_AUTH=1` (never on a shared deployment) |

Whatever the method, the result is the same: the server creates an **Open Proactive Agent session token** (random, stored hashed, 30 days by default, `SESSION_DAYS`) and the app keeps it in the iOS Keychain / Android Keystore. Restrict who can get in with `ALLOWED_EMAIL_DOMAINS=tamu.edu,example.org` in addition to your IdP's own assignment rules.

## How OIDC works here

```
app ──(Authorization Code + PKCE)──► your IdP ──► app gets an ID token
app ──POST /auth/oidc {idToken}──► server verifies signature (IdP's JWKS), issuer, audience, expiry
                                   └─► Open Proactive Agent session token
```

The app is a **public client**: no client secret ships in the app. The server never sees the person's password.

### Redirect URIs to register

| Where | Redirect URI |
|---|---|
| iOS & Android app | `openproactiveagent://auth` (or `<your scheme>://auth` if you white-label, [guide 7](07-mobile-app.md)) |
| Web app (PWA) | `https://<your deployment>/auth` |
| Expo Go during development | the `exp://…/--/auth` URI Expo prints; add it to a *dev* app registration only |

### Microsoft Entra ID (Azure AD)

1. Entra admin center → **App registrations → New registration**. Name: "Open Proactive Agent". Supported accounts: *this organizational directory only*.
2. **Authentication → Add a platform → Mobile and desktop applications**: custom redirect `openproactiveagent://auth`.
3. **Add a platform → Single-page application**: `https://agents.example.edu/auth` (for the PWA).
4. **Token configuration → Add optional claim → ID → email** (otherwise Open Proactive Agent falls back to `preferred_username`, which is usually the UPN and works too).
5. Optional: **Enterprise applications → Open Proactive Agent → Properties → Assignment required = Yes**, then assign the groups who should have access.

```bash
OIDC_ISSUER=https://login.microsoftonline.com/<tenant-id>/v2.0
OIDC_CLIENT_ID=<Application (client) ID>
OIDC_LABEL="Sign in with Microsoft"
```

### Okta

1. **Applications → Create App Integration → OIDC → Native Application**.
2. Grant type: Authorization Code (+ Refresh Token). Sign-in redirect URIs: `openproactiveagent://auth` and `https://agents.example.edu/auth`.
3. Assignments: the groups who should have access.

```bash
OIDC_ISSUER=https://<org>.okta.com          # or https://<org>.okta.com/oauth2/default for a custom auth server
OIDC_CLIENT_ID=<client id>
```

### Keycloak (also the easiest bridge to SAML/Shibboleth)

1. Realm → **Clients → Create** → OpenID Connect, *Client authentication: off* (public), Standard flow on.
2. Valid redirect URIs: `openproactiveagent://auth`, `https://agents.example.edu/auth`. Web origins: `https://agents.example.edu`.

```bash
OIDC_ISSUER=https://sso.example.edu/realms/<realm>
OIDC_CLIENT_ID=open-proactive-agent
```

### Shibboleth / SAML / InCommon (most universities)

The app speaks OIDC, so put an OIDC front door on your SAML IdP. Three common ways:

- **Your IdP already speaks OIDC.** Shibboleth IdP v4+ has an OIDC OP plugin; many campuses have it on. Ask your identity team for a public client. Then configure it like any OIDC issuer above.
- **Keycloak as a broker.** Keycloak is a SAML SP to your Shibboleth IdP (Identity Providers → SAML v2.0, import your IdP metadata, register Keycloak's SP metadata with your identity team / InCommon), and an OIDC provider to Open Proactive Agent.
- **Entra federation.** If your campus already federates Shibboleth into Entra ID, use the Entra recipe.

Ask for `email` (or `eduPersonPrincipalName` mapped to `email`) and `displayName` mapped to `name`.

### Google Workspace

Google only allows custom-scheme redirects for its iOS/Android client types, each bound to one platform's bundle id, and its web client type requires a secret. The clean options:

- **Put Google behind a broker** (Keycloak, Auth0, Okta) and use that broker's recipe. Recommended.
- Or use **Cloudflare Access with Google as the login method** (below). No Google client configuration in the app at all.

Set `ALLOWED_EMAIL_DOMAINS=yourdomain.com` either way.

## Cloudflare Access and WARP

If your org uses Cloudflare Zero Trust, you can avoid IdP app registrations entirely: Cloudflare Access does the login with whatever IdPs you've connected to it, and Open Proactive Agent verifies the signed `Cf-Access-Jwt-Assertion` header Cloudflare adds.

### 1. Put the server behind a Cloudflare Tunnel

```bash
cloudflared tunnel create open-proactive-agent
cloudflared tunnel route dns open-proactive-agent agents.example.edu
# config.yml: ingress: - hostname: agents.example.edu  service: http://localhost:8787
cloudflared tunnel run open-proactive-agent
```
The origin then has no public port at all.

### 2. Choose how phones reach it

**Option A: any device, browser login (simplest).** Create one Access application for just the sign-in path, so the API stays reachable with Open Proactive Agent tokens:

- Zero Trust → **Access → Applications → Add → Self-hosted**
- Domain `agents.example.edu`, **path** `auth/proxy/start`
- Policy: Allow, *Emails ending in* `@example.edu` (or your groups)

When someone taps **Sign in** in the app, it opens `/auth/proxy/start` in a secure browser sheet; Access shows your org's login; Open Proactive Agent reads the verified identity and hands a session token back to the app through `openproactiveagent://auth`.

**Option B: managed devices with the Cloudflare One (WARP) client.** Protect the *whole* hostname with Access, and let enrolled devices through without a login page:

- Make the Access application cover `agents.example.edu` (no path).
- Turn on WARP authentication identity for your Zero Trust org, and allow it in the application's login methods / policy. (Cloudflare's dashboard labels move around; search their docs for "WARP authentication identity".)
- Enroll phones in your Zero Trust org with the Cloudflare One Agent app.

Now every request from an enrolled phone arrives with Cloudflare's signed identity header, and Open Proactive Agent signs people in from that header alone. Unenrolled devices can't reach the server at all. This is the strongest setup if you already manage devices.

### 3. Configure Open Proactive Agent

Find the **Application Audience (AUD) Tag** on the Access application's overview page.

```bash
PROXY_AUTH=cloudflare
CF_ACCESS_TEAM_DOMAIN=https://<your-team>.cloudflareaccess.com
CF_ACCESS_AUD=<AUD tag>        # comma-separate if you have two Access apps (options A and B)
PROXY_LABEL="Sign in with Cloudflare"
PUBLIC_URL=https://agents.example.edu
```

Open Proactive Agent verifies the token's signature against `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, the issuer and the audience. A forged header fails verification. Service tokens (no email) are not treated as users.

## Other identity-aware proxies (header mode)

oauth2-proxy, Pomerium, Authelia, nginx + an SSO module, and Tailscale Serve all pass the signed-in user's email as a header. Headers are trivial to forge, so Open Proactive Agent needs proof that a request came through the proxy:

```bash
PROXY_AUTH=header
PROXY_EMAIL_HEADER=x-forwarded-email        # Tailscale Serve: tailscale-user-login
PROXY_NAME_HEADER=x-forwarded-user          # optional
# Either: a secret the proxy adds to every request
PROXY_SECRET_HEADER=x-opa-proxy-secret
PROXY_SECRET=<long random string>
# Or: the proxy runs on this host and Open Proactive Agent only listens on 127.0.0.1
PROXY_TRUST_LOCALHOST=1
```

With `PROXY_TRUST_LOCALHOST`, make sure the proxy **overwrites** the email header (never passes a client's value through) and that port 8787 isn't reachable from outside. Tailscale Serve does this for you.

## Signing out and revoking

- The app's **Sign out** deletes its session on the server (`DELETE /api/session`).
- To cut someone off: remove them in your IdP / Access policy (no new sessions), and delete their rows from `sessions` (existing ones). Lower `SESSION_DAYS` if you need faster offboarding.

## Checklist

- [ ] At least one method configured; `DEV_AUTH` is **off** on anything shared
- [ ] Redirect URIs registered for the app scheme and the PWA
- [ ] `ALLOWED_EMAIL_DOMAINS` set
- [ ] Signed in from a phone through the real IdP or Access
- [ ] (Cloudflare) the origin is only reachable through the tunnel

Next: [the agent and its tools](04-agent-and-tools.md).
