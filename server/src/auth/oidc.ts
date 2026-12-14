/**
 * OpenID Connect. The app runs the login (Authorization Code + PKCE) directly against your IdP,
 * then sends the ID token here. We verify its signature, issuer, audience and expiry against the
 * IdP's published keys, and exchange it for an Open Proactive Agent session.
 *
 * Works with Microsoft Entra ID, Okta, Google Workspace, Auth0, Keycloak, Ping, OneLogin, JumpCloud,
 * and SAML/Shibboleth IdPs fronted by an OIDC bridge (Keycloak, SATOSA, Entra federation). See docs/03-auth.md.
 */
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { config } from '../config.ts';
import { AuthError } from './sessions.ts';

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
let issuer: string | undefined;

async function keys() {
  if (jwks) return { jwks, issuer: issuer! };
  const oidc = config.auth.oidc!;
  const res = await fetch(`${oidc.issuer}/.well-known/openid-configuration`);
  if (!res.ok) throw new Error(`Could not load OIDC discovery from ${oidc.issuer} (${res.status})`);
  const meta = (await res.json()) as { jwks_uri: string; issuer: string };
  jwks = createRemoteJWKSet(new URL(meta.jwks_uri));
  issuer = meta.issuer;
  return { jwks, issuer };
}

export async function verifyIdToken(idToken: string): Promise<{ email: string; name: string }> {
  const oidc = config.auth.oidc;
  if (!oidc) throw new AuthError('OIDC sign-in is not configured on this deployment.');
  const k = await keys();
  let payload: JWTPayload & Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(idToken, k.jwks, {
      issuer: k.issuer,
      audience: [oidc.clientId, ...oidc.extraAudiences],
      clockTolerance: 60,
    }));
  } catch (err) {
    throw new AuthError(`The sign-in token was not accepted: ${(err as Error).message}`);
  }
  if (payload.email_verified === false) throw new AuthError('Your email address is not verified with your identity provider.');
  const email = (payload.email ?? payload.preferred_username ?? payload.upn) as string | undefined;
  if (!email || !email.includes('@')) throw new AuthError('The identity provider did not share an email address. Add the "email" scope/claim.');
  const name = (payload.name as string | undefined)
    ?? ([payload.given_name, payload.family_name].filter(Boolean).join(' ') || email);
  return { email, name };
}
