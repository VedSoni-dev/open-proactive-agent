/** HTTP API. The wire types live in packages/protocol; this file is the only place routes are defined. */
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { z } from 'zod';
import QRCode from 'qrcode';
import { config } from './config.ts';
import * as db from './db.ts';
import { subscribe, publish } from './events.ts';
import { AuthError, revokeToken, signIn, userForToken } from './auth/sessions.ts';
import { verifyIdToken } from './auth/oidc.ts';
import { identityFromProxy, redirectAllowed } from './auth/proxy.ts';
import { approvalDecided, cancelRun, enqueue, pauseRun, resumeRun } from './agent/runner.ts';
import { fireRoutine, nextRunAt, scheduleRoutine, unscheduleRoutine, validateSchedule } from './routines.ts';
import { computerEnabled, computerStatus, listFiles, readFile } from './computer/docker.ts';
import type { AuthMethod, Discovery, Routine, StartRunResponse, User } from '@open-proactive-agent/protocol';

const PROTOCOL = 1;
/** TCP peer address from the Node adapter (not a header, so it can't be forged). */
const remoteAddress = (c: Context): string | undefined => (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress;
type Env = { Variables: { user: User; token?: string } };
export const app = new Hono<Env>();

app.onError((err, c) => {
  if (err instanceof AuthError) return c.json({ error: err.message }, 401);
  if (err instanceof z.ZodError) return c.json({ error: 'Invalid request', detail: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, 400);
  console.error(err);
  return c.json({ error: 'Something went wrong', detail: (err as Error).message }, 500);
});

// --------------------------------------------------------------------------- discovery & health

export function discovery(): Discovery {
  const auth: AuthMethod[] = [];
  const a = config.auth;
  if (a.oidc) auth.push({ type: 'oidc', label: a.oidc.label, issuer: a.oidc.issuer, clientId: a.oidc.clientId, scopes: a.oidc.scopes });
  if (a.proxy) auth.push({ type: 'proxy', label: a.proxy.label, startUrl: `${config.publicUrl}/auth/proxy/start` });
  if (a.dev) auth.push({ type: 'dev', label: 'Developer sign-in (no password)' });
  return {
    protocol: PROTOCOL,
    name: config.org.name,
    logoUrl: config.org.logoUrl,
    accentColor: config.org.accentColor,
    apiBase: config.publicUrl,
    auth,
    features: { computer: computerEnabled(), routines: true, push: config.push.provider !== 'none' },
  };
}

app.get('/.well-known/open-proactive-agent.json', (c) => {
  c.header('access-control-allow-origin', '*');
  return c.json(discovery());
});
app.get('/health', (c) => c.json({ ok: true }));

/** A page admins can print or post: scan with the Open Proactive Agent app to connect to this deployment. */
app.get('/join', async (c) => {
  const link = `${process.env.APP_SCHEME ?? 'openproactiveagent'}://connect?url=${encodeURIComponent(config.publicUrl)}`;
  const svg = await QRCode.toString(link, { type: 'svg', margin: 1, width: 280 });
  const name = config.org.name.replace(/[<>&"]/g, '');
  return c.html(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect to ${name}</title>
<body style="font:16px system-ui;display:grid;place-items:center;min-height:90vh;text-align:center;color:#111">
<div><h1 style="font-weight:600">${name}</h1><p>Scan this code with the Open Proactive Agent app,<br>or enter <b>${config.publicUrl}</b></p>${svg}</div></body>`);
});

// --------------------------------------------------------------------------- auth

app.post('/auth/oidc', async (c) => {
  const { idToken } = z.object({ idToken: z.string().min(20) }).parse(await c.req.json());
  const id = await verifyIdToken(idToken);
  return c.json(signIn(id.email, id.name));
});

app.post('/auth/dev', async (c) => {
  if (!config.auth.dev) return c.json({ error: 'Developer sign-in is off (DEV_AUTH).' }, 404);
  const { email, name } = z.object({ email: z.string().email(), name: z.string().optional() }).parse(await c.req.json());
  return c.json(signIn(email, name ?? email.split('@')[0]));
});

/** Proxy sign-in: the proxy authenticates the browser, we mint a session and hand it back to the app. */
app.get('/auth/proxy/start', async (c) => {
  const redirect = c.req.query('redirect') ?? '';
  if (!redirectAllowed(redirect)) return c.text('This redirect is not allowed. Add it to AUTH_REDIRECT_ALLOWLIST.', 400);
  const id = await identityFromProxy((h) => c.req.header(h), remoteAddress(c));
  if (!id) return c.text('The proxy did not identify you. Is this path protected by your proxy (Cloudflare Access, etc.)?', 401);
  const s = signIn(id.email, id.name);
  const url = new URL(redirect);
  url.searchParams.set('token', s.token);
  url.searchParams.set('expiresAt', s.expiresAt);
  return c.redirect(url.toString(), 302);
});

// --------------------------------------------------------------------------- API auth middleware

app.use('/api/*', async (c, next) => {
  // The PWA may be served from another origin during development.
  c.header('access-control-allow-origin', c.req.header('origin') ?? '*');
  c.header('access-control-allow-headers', 'authorization, content-type');
  c.header('access-control-allow-methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  if (c.req.method === 'OPTIONS') return c.body(null, 204);
  return next();
});

app.use('/api/*', async (c, next) => {
  if (c.req.method === 'OPTIONS') return next();
  const bearer = c.req.header('authorization')?.match(/^Bearer (.+)$/i)?.[1] ?? c.req.query('token');
  if (bearer) {
    const user = userForToken(bearer);
    if (!user) return c.json({ error: 'Your session has expired. Sign in again.' }, 401);
    c.set('user', user);
    c.set('token', bearer);
    return next();
  }
  // Devices behind Cloudflare Access / WARP carry their identity on every request.
  const id = await identityFromProxy((h) => c.req.header(h), remoteAddress(c));
  if (id) {
    c.set('user', db.upsertUser(id.email, id.name));
    return next();
  }
  return c.json({ error: 'Sign in required' }, 401);
});

const uid = (c: Context<Env>) => c.get('user').id;
const text = z.object({ text: z.string().min(1).max(50_000) });

app.get('/api/me', (c) => c.json(c.get('user')));
app.delete('/api/session', (c) => { const t = c.get('token'); if (t) revokeToken(t); return c.json({ ok: true }); });

// --------------------------------------------------------------------------- feed

app.get('/api/feed', (c) => c.json(db.listFeed(uid(c), c.req.query('before'))));
app.post('/api/feed/:id/read', (c) => { db.markFeedRead(uid(c), c.req.param('id')); return c.json({ ok: true }); });

// --------------------------------------------------------------------------- threads

function startRun(userId: string, threadId: string): StartRunResponse {
  const run = db.createRun(userId, threadId, 'user');
  enqueue(run.id);
  publish(userId, { type: 'run', run });
  return { thread: db.getThread(userId, threadId)!, run };
}

app.get('/api/threads', (c) => c.json(db.listThreads(uid(c))));
app.post('/api/threads', async (c) => {
  const body = text.parse(await c.req.json());
  const title = body.text.split('\n')[0].slice(0, 80);
  const thread = db.createThread(uid(c), title);
  publish(uid(c), { type: 'message', message: db.addMessage({ threadId: thread.id, role: 'user', text: body.text }) });
  return c.json(startRun(uid(c), thread.id));
});
app.get('/api/threads/:id/messages', (c) => {
  const t = db.getThread(uid(c), c.req.param('id'));
  return t ? c.json(db.listMessages(t.id)) : c.json({ error: 'Not found' }, 404);
});
app.post('/api/threads/:id/messages', async (c) => {
  const t = db.getThread(uid(c), c.req.param('id'));
  if (!t) return c.json({ error: 'Not found' }, 404);
  if (db.listRuns(uid(c), true).some((r) => r.threadId === t.id)) {
    return c.json({ error: 'The agent is still working on this thread. Pause or cancel it first.' }, 409);
  }
  const body = text.parse(await c.req.json());
  publish(uid(c), { type: 'message', message: db.addMessage({ threadId: t.id, role: 'user', text: body.text }) });
  return c.json(startRun(uid(c), t.id));
});

// --------------------------------------------------------------------------- runs & approvals

app.get('/api/runs', (c) => c.json(db.listRuns(uid(c), c.req.query('active') === '1')));
for (const [action, fn] of [['pause', pauseRun], ['resume', resumeRun], ['cancel', cancelRun]] as const) {
  app.post(`/api/runs/:id/${action}`, (c) => {
    const run = db.getUserRun(uid(c), c.req.param('id'));
    if (!run) return c.json({ error: 'Not found' }, 404);
    return c.json(fn(run.id));
  });
}

app.get('/api/approvals', (c) => c.json(db.listApprovals(uid(c), c.req.query('status') === 'all' ? undefined : c.req.query('status'))));
app.post('/api/approvals/:id', async (c) => {
  const body = z.object({ approve: z.boolean(), note: z.string().max(2000).optional() }).parse(await c.req.json());
  const a = db.decideApproval(uid(c), c.req.param('id'), body.approve, body.note);
  if (!a) return c.json({ error: 'Not found or already decided' }, 404);
  publish(uid(c), { type: 'approval', approval: a });
  approvalDecided(a.runId);
  return c.json(a);
});

// --------------------------------------------------------------------------- routines

const withNext = (r: Routine): Routine => ({ ...r, nextRunAt: nextRunAt(r.id) });
const routineBody = z.object({
  name: z.string().min(1).max(120),
  instruction: z.string().min(1).max(10_000),
  schedule: z.string().min(9).max(100),
  timezone: z.string().min(1).max(64),
});

app.get('/api/routines', (c) => c.json(db.listRoutines(uid(c)).map(withNext)));
app.post('/api/routines', async (c) => {
  const body = routineBody.parse(await c.req.json());
  validateSchedule(body.schedule, body.timezone);
  const r = db.createRoutine(uid(c), body);
  scheduleRoutine({ ...r, userId: uid(c) });
  return c.json(withNext(r));
});
app.patch('/api/routines/:id', async (c) => {
  const body = routineBody.partial().extend({ enabled: z.boolean().optional() }).parse(await c.req.json());
  const cur = db.getRoutine(uid(c), c.req.param('id'));
  if (!cur) return c.json({ error: 'Not found' }, 404);
  validateSchedule(body.schedule ?? cur.schedule, body.timezone ?? cur.timezone);
  const r = db.updateRoutine(uid(c), cur.id, body)!;
  scheduleRoutine({ ...r, userId: uid(c) });
  return c.json(withNext(r));
});
app.delete('/api/routines/:id', (c) => {
  unscheduleRoutine(c.req.param('id'));
  db.deleteRoutine(uid(c), c.req.param('id'));
  return c.json({ ok: true });
});
app.post('/api/routines/:id/run', (c) => {
  const r = db.getRoutine(uid(c), c.req.param('id'));
  if (!r) return c.json({ error: 'Not found' }, 404);
  return c.json(fireRoutine({ ...r, userId: uid(c) }));
});

// --------------------------------------------------------------------------- cloud computer

app.get('/api/computer', async (c) => c.json(await computerStatus(uid(c))));
app.get('/api/computer/files', async (c) => c.json(await listFiles(uid(c), c.req.query('path') ?? '/workspace')));
app.get('/api/computer/files/raw', async (c) => {
  const path = c.req.query('path') ?? '';
  const buf = await readFile(uid(c), path);
  const type = /\.png$/i.test(path) ? 'image/png' : /\.jpe?g$/i.test(path) ? 'image/jpeg' : /\.pdf$/i.test(path) ? 'application/pdf' : 'application/octet-stream';
  return c.body(new Uint8Array(buf), 200, { 'content-type': type, 'cache-control': 'private, max-age=60' });
});
app.get('/api/computer/log', (c) => c.json(db.listComputerLog(uid(c))));

// --------------------------------------------------------------------------- memory & devices

app.get('/api/memory', (c) => c.json(db.listMemories(uid(c))));
app.delete('/api/memory/:id', (c) => { db.deleteMemory(uid(c), c.req.param('id')); return c.json({ ok: true }); });

app.post('/api/devices', async (c) => {
  const body = z.object({
    pushToken: z.string().min(10).max(500),
    platform: z.enum(['ios', 'android', 'web']),
    provider: z.enum(['expo', 'apns', 'fcm']),
  }).parse(await c.req.json());
  db.upsertDevice(uid(c), body.pushToken, body.platform, body.provider);
  return c.json({ ok: true });
});

// --------------------------------------------------------------------------- live events (SSE)

app.get('/api/events', (c) =>
  streamSSE(c, async (stream) => {
    const queue: string[] = [];
    let wake: (() => void) | undefined;
    const off = subscribe(uid(c), (e) => { queue.push(JSON.stringify(e)); wake?.(); });
    stream.onAbort(() => { off(); wake?.(); });
    await stream.writeSSE({ event: 'ready', data: '{}' });
    while (!stream.aborted) {
      while (queue.length) await stream.writeSSE({ data: queue.shift()! });
      await new Promise<void>((r) => { wake = r; setTimeout(r, 25_000); });
      wake = undefined;
      if (!queue.length && !stream.aborted) await stream.writeSSE({ event: 'ping', data: '{}' });
    }
    off();
  }),
);

// --------------------------------------------------------------------------- the web app (PWA)

const webDir = process.env.WEB_APP_DIR ?? '../app/dist';
if (existsSync(webDir)) {
  // The web app (PWA) is served at the root. Any other GET falls back to index.html for client-side routes,
  // including /auth, where the web build finishes sign-in.
  app.use('/*', serveStatic({ root: webDir }));
  app.get('*', serveStatic({ path: `${webDir}/index.html` }));
}
