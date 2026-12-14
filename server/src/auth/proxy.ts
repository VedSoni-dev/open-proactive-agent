/**
 * Identity-aware proxies. The deployment sits behind something that already knows who the user is:
 *
 * - cloudflare: Cloudflare Access (Zero Trust). Includes phones enrolled in Cloudflare WARP, which can
 *   reach Access apps with no browser login when "WARP authentication identity" is on.
 *   We verify the Cf-Access-Jwt-Assertion header (or CF_Authorization cookie) against your team's keys.
 * - header: any proxy that sets a trusted email header (Tailscale Serve, oauth2-proxy, Pomerium, Authelia,
 *   nginx + SSO). Because headers are easy to forge, the proxy must also send a shared secret header.
 */
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { config } from '../config.ts';

let cfJwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function cookie(header: string | undefined, name: string): string | undefined {
  return header?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1];
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * @param get     reads a request header (lower-case name)
 * @param remote  the TCP peer address, used by PROXY_TRUST_LOCALHOST
 */
export async function identityFromProxy(get: (h: string) => string | undefined, remote?: string): Promise<{ email: string; name: string } | null> {
  const p = config.auth.proxy;
  if (!p) return null;

  if (p.kind === 'cloudflare') {
    const token = get('cf-access-jwt-assertion') ?? cookie(get('cookie'), 'CF_Authorization');
    if (!token) return null;
    if (!p.cloudflare.teamDomain || !p.cloudflare.aud.length) throw new Error('Set CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD');
    cfJwks ??= createRemoteJWKSet(new URL(`${p.cloudflare.teamDomain}/cdn-cgi/access/certs`));
    try {
      const { payload } = await jwtVerify(token, cfJwks, { issuer: p.cloudflare.teamDomain, audience: p.cloudflare.aud });
      const email = payload.email as string | undefined;
      if (!email) return null; // service tokens have no email; they are not users
      return { email, name: (payload.name as string | undefined) ?? email };
    } catch {
      return null;
    }
  }

  // header mode
  const h = p.header;
  // Headers are trivial to forge, so a request must prove it came through the proxy: either it carries the
  // shared secret the proxy adds, or it arrives from this machine and the proxy is the only thing listening there.
  const viaSecret = !!(h.secretHeader && h.secret && get(h.secretHeader) === h.secret);
  const viaLoopback = h.trustLocalhost && !!remote && LOOPBACK.has(remote);
  if (!h.secretHeader && !h.trustLocalhost) throw new Error('PROXY_AUTH=header needs PROXY_SECRET_HEADER + PROXY_SECRET, or PROXY_TRUST_LOCALHOST=1');
  if (!viaSecret && !viaLoopback) return null;
  const email = get(h.emailHeader);
  if (!email || !email.includes('@')) return null;
  return { email, name: (h.nameHeader && get(h.nameHeader)) || email };
}

/** The proxy login may only hand the token to the app's scheme or allow-listed web origins. */
export function redirectAllowed(redirect: string): boolean {
  return config.auth.redirectAllowlist.some((prefix) => redirect.startsWith(prefix));
}
