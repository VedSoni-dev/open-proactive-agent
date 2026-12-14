import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.ts';
import { deleteSession, insertSession, sessionUser, upsertUser } from '../db.ts';
import type { Session, User } from '@open-proactive-agent/protocol';

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

export class AuthError extends Error {}

/** Only people from the allowed email domains may sign in (when ALLOWED_EMAIL_DOMAINS is set). */
export function assertAllowed(email: string) {
  const domains = config.auth.allowedDomains;
  if (!domains.length) return;
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain || !domains.some((d) => domain === d.toLowerCase() || domain.endsWith('.' + d.toLowerCase()))) {
    throw new AuthError(`${email} is not allowed on this deployment.`);
  }
}

export function signIn(email: string, name: string): Session {
  assertAllowed(email);
  const user = upsertUser(email, name);
  return issueSession(user);
}

export function issueSession(user: User): Session {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + config.auth.sessionDays * 86_400_000).toISOString();
  insertSession(hashToken(token), user.id, expiresAt);
  return { token, expiresAt, user };
}

export const userForToken = (token: string) => sessionUser(hashToken(token));
export const revokeToken = (token: string) => deleteSession(hashToken(token));
