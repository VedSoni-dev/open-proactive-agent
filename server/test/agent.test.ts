/**
 * End-to-end through the HTTP API with a scripted model: sign in, delegate a task, the agent asks
 * for approval, the user approves from the "phone", the run finishes and lands in the feed.
 * Run: npm test -w server
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'opa-test-'));
process.env.DEV_AUTH = '1';
process.env.PUSH_PROVIDER = 'none';
process.env.COMPUTER_DRIVER = 'none';

const { app } = await import('../src/app.ts');
const { setInference } = await import('../src/inference/index.ts');
const { contextWindow, unansweredCalls } = await import('../src/agent/runner.ts');
const { toAnthropic } = await import('../src/inference/anthropic.ts');

// A model that: 1) asks to create a routine, 2) after the result, answers.
let calls = 0;
setInference({
  async chat(req) {
    calls++;
    const last = req.messages.at(-1)!;
    if (last.role === 'user') {
      return {
        text: 'Setting that up.',
        toolCalls: [{ id: 'call_1', name: 'create_routine', arguments: { name: 'Papers', instruction: 'Find new RAG papers', schedule: '0 8 * * 1-5', timezone: 'America/Chicago' } }],
      };
    }
    return { text: `Done. Tool said: ${last.text}`, toolCalls: [] };
  },
});

const json = (body: unknown, token?: string) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});
const get = async (path: string, token: string) => (await app.request(path, { headers: { authorization: `Bearer ${token}` } })).json();
const until = async (fn: () => Promise<boolean>) => {
  for (let i = 0; i < 100; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 20)); }
  throw new Error('timed out');
};

test('discovery lists the dev sign-in', async () => {
  const d = await (await app.request('/.well-known/open-proactive-agent.json')).json();
  assert.equal(d.protocol, 1);
  assert.deepEqual(d.auth.map((a: { type: string }) => a.type), ['dev']);
});

test('API refuses requests without a session', async () => {
  assert.equal((await app.request('/api/feed')).status, 401);
});

test('delegate → approval → approve → done', async () => {
  const s = await (await app.request('/auth/dev', json({ email: 'ada@example.edu' }))).json();
  assert.ok(s.token);

  const start = await (await app.request('/api/threads', json({ text: 'Every weekday morning, find new RAG papers' }, s.token))).json();
  const runId = start.run.id;

  await until(async () => (await get(`/api/runs`, s.token)).find((r: any) => r.id === runId)?.status === 'waiting_approval');
  const [approval] = await get('/api/approvals?status=pending', s.token);
  assert.equal(approval.toolName, 'create_routine');
  const feed = await get('/api/feed', s.token);
  assert.equal(feed[0].kind, 'approval');
  assert.equal(feed[0].approvalId, approval.id);

  const decided = await (await app.request(`/api/approvals/${approval.id}`, json({ approve: true }, s.token))).json();
  assert.equal(decided.status, 'approved');

  await until(async () => (await get(`/api/runs`, s.token)).find((r: any) => r.id === runId)?.status === 'done');
  const routines = await get('/api/routines', s.token);
  assert.equal(routines.length, 1);
  assert.ok(routines[0].nextRunAt, 'routine is scheduled');
  const messages = await get(`/api/threads/${start.thread.id}/messages`, s.token);
  assert.deepEqual(messages.map((m: any) => m.role), ['user', 'assistant', 'tool', 'assistant']);
  assert.match(messages.at(-1).text, /Routine .* created/);
  assert.equal(calls, 2);
});

test('denying an approval tells the agent', async () => {
  const s = await (await app.request('/auth/dev', json({ email: 'bo@example.edu' }))).json();
  const start = await (await app.request('/api/threads', json({ text: 'Set up a routine' }, s.token))).json();
  await until(async () => (await get('/api/approvals?status=pending', s.token)).length === 1);
  const [a] = await get('/api/approvals?status=pending', s.token);
  await app.request(`/api/approvals/${a.id}`, json({ approve: false, note: 'not now' }, s.token));
  await until(async () => (await get('/api/runs', s.token))[0].status === 'done');
  const messages = await get(`/api/threads/${start.thread.id}/messages`, s.token);
  assert.match(messages[2].text, /declined.*not now/);
  assert.equal((await get('/api/routines', s.token)).length, 0);
});

test('one user cannot see another user\'s threads', async () => {
  const a = await (await app.request('/auth/dev', json({ email: 'ada@example.edu' }))).json();
  const b = await (await app.request('/auth/dev', json({ email: 'eve@example.edu' }))).json();
  const [thread] = await get('/api/threads', a.token);
  const r = await app.request(`/api/threads/${thread.id}/messages`, { headers: { authorization: `Bearer ${b.token}` } });
  assert.equal(r.status, 404);
});

test('unansweredCalls and contextWindow keep tool results paired', () => {
  const m = (role: any, extra: any = {}) => ({ id: Math.random().toString(), threadId: 't', role, text: 'x', createdAt: '', ...extra });
  const msgs = [m('user'), m('assistant', { toolCalls: [{ id: 'a', name: 'n', arguments: {} }, { id: 'b', name: 'n', arguments: {} }] }), m('tool', { toolCallId: 'a' })];
  assert.deepEqual(unansweredCalls(msgs).map((c) => c.id), ['b']);
  assert.equal(contextWindow(msgs)[0].role, 'user');
});

test('Anthropic conversion merges tool results into one user turn', () => {
  const out = toAnthropic([
    { role: 'user', text: 'hi' },
    { role: 'assistant', text: '', toolCalls: [{ id: 'a', name: 'x', arguments: {} }, { id: 'b', name: 'y', arguments: {} }] },
    { role: 'tool', text: '1', toolCallId: 'a' },
    { role: 'tool', text: '2', toolCallId: 'b' },
  ]);
  assert.deepEqual(out.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.equal(out[2].content.length, 2);
});
