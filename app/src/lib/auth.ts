import type { Session } from '@open-proactive-agent/protocol';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { fetchMe } from './api';
import { appConfig } from './config';

WebBrowser.maybeCompleteAuthSession();

/** The redirect URI to register with your IdP: `openproactiveagent://auth` on device, `<origin>/auth` on web. */
export function redirectUri(): string {
  return AuthSession.makeRedirectUri({ scheme: appConfig.scheme, path: 'auth' });
}

/**
 * Sign in through an identity-aware proxy (Cloudflare Access, Tailscale, oauth2-proxy, Pomerium, IAP).
 * The proxy handles the login page; the server redirects back with an Open Proactive Agent token.
 */
export async function proxySignIn(apiBase: string, startUrl: string): Promise<Session | null> {
  const redirect = redirectUri();
  const sep = startUrl.includes('?') ? '&' : '?';
  const result = await WebBrowser.openAuthSessionAsync(`${startUrl}${sep}redirect=${encodeURIComponent(redirect)}`, redirect);
  if (result.type !== 'success') return null;
  const params = new URL(result.url).searchParams;
  const token = params.get('token');
  if (!token) {
    throw new Error(params.get('error') || 'Sign-in did not return a token.');
  }
  const expiresAt = params.get('expiresAt') || new Date(Date.now() + 30 * 86400_000).toISOString();
  const user = await fetchMe(apiBase, token);
  return { token, expiresAt, user };
}
