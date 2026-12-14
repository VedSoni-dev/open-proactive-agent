/**
 * Storage: one SQLite file (Node's built-in node:sqlite, no native dependency).
 * Fine for a team or a department. For thousands of users, swap this module for Postgres;
 * nothing outside it writes SQL.
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from './config.ts';
import type {
  Approval, ComputerLogEntry, FeedItem, FeedKind, MemoryItem, Message, Routine, Run, RunStatus, Thread, ToolCall, User,
} from '@open-proactive-agent/protocol';

mkdirSync(config.dataDir, { recursive: true });
export const db = new DatabaseSync(process.env.DB_PATH ?? join(config.dataDir, 'opa.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS threads (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  role TEXT NOT NULL, text TEXT NOT NULL, tool_calls TEXT, tool_call_id TEXT, tool_name TEXT, created_at TEXT NOT NULL,
  seq INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_id, seq);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL, status TEXT NOT NULL, trigger TEXT NOT NULL, routine_id TEXT,
  activity TEXT, error TEXT, steps INTEGER NOT NULL DEFAULT 0, started_at TEXT NOT NULL, finished_at TEXT
);
CREATE INDEX IF NOT EXISTS runs_user ON runs(user_id, started_at);
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE, thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL, tool_call_id TEXT NOT NULL, tool_name TEXT NOT NULL, summary TEXT NOT NULL,
  arguments TEXT NOT NULL, status TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL, decided_at TEXT,
  UNIQUE(run_id, tool_call_id)
);
CREATE TABLE IF NOT EXISTS feed (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL,
  title TEXT NOT NULL, body TEXT NOT NULL, thread_id TEXT, run_id TEXT, approval_id TEXT,
  read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feed_user ON feed(user_id, created_at);
CREATE TABLE IF NOT EXISTS routines (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  instruction TEXT NOT NULL, schedule TEXT NOT NULL, timezone TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  push_token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL, provider TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS computer_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, at TEXT NOT NULL, command TEXT NOT NULL,
  exit_code INTEGER NOT NULL, output TEXT NOT NULL
);
`);

export const now = () => new Date().toISOString();
export const newId = () => randomUUID();

type Row = Record<string, any>;
const one = (sql: string, ...p: any[]) => db.prepare(sql).get(...p) as Row | undefined;
const all = (sql: string, ...p: any[]) => db.prepare(sql).all(...p) as Row[];
const exec = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);

// ---------------------------------------------------------------- users & sessions
const toUser = (r: Row): User => ({ id: r.id, email: r.email, name: r.name });

export function upsertUser(email: string, name: string): User {
  const e = email.toLowerCase();
  const existing = one('SELECT * FROM users WHERE email = ?', e);
  if (existing) {
    if (name && name !== existing.name) exec('UPDATE users SET name = ? WHERE id = ?', name, existing.id);
    return toUser({ ...existing, name: name || existing.name });
  }
  const id = newId();
  exec('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)', id, e, name || e, now());
  return { id, email: e, name: name || e };
}
export const getUser = (id: string) => { const r = one('SELECT * FROM users WHERE id = ?', id); return r && toUser(r); };
export const allUserIds = () => all('SELECT id FROM users').map((r) => r.id as string);

export function insertSession(tokenHash: string, userId: string, expiresAt: string) {
  exec('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', tokenHash, userId, expiresAt, now());
}
export function sessionUser(tokenHash: string): User | undefined {
  const r = one(
    'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?', tokenHash, now(),
  );
  return r && toUser(r);
}
export const deleteSession = (tokenHash: string) => exec('DELETE FROM sessions WHERE token_hash = ?', tokenHash);

// ---------------------------------------------------------------- threads & messages
function toThread(r: Row): Thread {
  const run = one('SELECT status FROM runs WHERE thread_id = ? ORDER BY started_at DESC LIMIT 1', r.id);
  return { id: r.id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at, status: (run?.status as RunStatus) ?? 'idle' };
}
export function createThread(userId: string, title: string): Thread {
  const id = newId(); const t = now();
  exec('INSERT INTO threads (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', id, userId, title, t, t);
  return toThread({ id, title, created_at: t, updated_at: t });
}
export const getThread = (userId: string, id: string) => {
  const r = one('SELECT * FROM threads WHERE id = ? AND user_id = ?', id, userId); return r && toThread(r);
};
export const listThreads = (userId: string) =>
  all('SELECT * FROM threads WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200', userId).map(toThread);

function toMessage(r: Row): Message {
  return {
    id: r.id, threadId: r.thread_id, role: r.role, text: r.text,
    toolCalls: r.tool_calls ? (JSON.parse(r.tool_calls) as ToolCall[]) : undefined,
    toolCallId: r.tool_call_id ?? undefined, toolName: r.tool_name ?? undefined, createdAt: r.created_at,
  };
}
export function addMessage(m: Omit<Message, 'id' | 'createdAt'>): Message {
  const id = newId(); const t = now();
  const seq = (one('SELECT COALESCE(MAX(seq), 0) + 1 AS s FROM messages WHERE thread_id = ?', m.threadId)!.s as number);
  exec(
    'INSERT INTO messages (id, thread_id, role, text, tool_calls, tool_call_id, tool_name, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, m.threadId, m.role, m.text, m.toolCalls?.length ? JSON.stringify(m.toolCalls) : null, m.toolCallId ?? null, m.toolName ?? null, t, seq,
  );
  exec('UPDATE threads SET updated_at = ? WHERE id = ?', t, m.threadId);
  return { ...m, id, createdAt: t };
}
export const listMessages = (threadId: string) =>
  all('SELECT * FROM messages WHERE thread_id = ? ORDER BY seq', threadId).map(toMessage);

// ---------------------------------------------------------------- runs
function toRun(r: Row): Run {
  return {
    id: r.id, threadId: r.thread_id, status: r.status, trigger: r.trigger, routineId: r.routine_id ?? undefined,
    activity: r.activity ?? undefined, error: r.error ?? undefined, startedAt: r.started_at,
    finishedAt: r.finished_at ?? undefined, steps: r.steps,
  };
}
export function createRun(userId: string, threadId: string, trigger: Run['trigger'], routineId?: string): Run {
  const id = newId();
  exec(
    'INSERT INTO runs (id, thread_id, user_id, status, trigger, routine_id, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, threadId, userId, 'queued', trigger, routineId ?? null, now(),
  );
  return getRun(id)!;
}
export const getRun = (id: string) => { const r = one('SELECT * FROM runs WHERE id = ?', id); return r && toRun(r); };
export const runOwner = (id: string) => one('SELECT user_id FROM runs WHERE id = ?', id)?.user_id as string | undefined;
export const getUserRun = (userId: string, id: string) => {
  const r = one('SELECT * FROM runs WHERE id = ? AND user_id = ?', id, userId); return r && toRun(r);
};
export function listRuns(userId: string, activeOnly: boolean): Run[] {
  const sql = activeOnly
    ? `SELECT * FROM runs WHERE user_id = ? AND status IN ('queued','running','waiting_approval','paused') ORDER BY started_at DESC`
    : 'SELECT * FROM runs WHERE user_id = ? ORDER BY started_at DESC LIMIT 100';
  return all(sql, userId).map(toRun);
}
export function updateRun(id: string, patch: Partial<Pick<Run, 'status' | 'activity' | 'error' | 'steps' | 'finishedAt'>>) {
  const cols: string[] = []; const vals: any[] = [];
  const map: Record<string, string> = { status: 'status', activity: 'activity', error: 'error', steps: 'steps', finishedAt: 'finished_at' };
  for (const [k, v] of Object.entries(patch)) { cols.push(`${map[k]} = ?`); vals.push(v ?? null); }
  if (cols.length) exec(`UPDATE runs SET ${cols.join(', ')} WHERE id = ?`, ...vals, id);
  return getRun(id)!;
}
export const runsWithStatus = (statuses: RunStatus[]) =>
  all(`SELECT * FROM runs WHERE status IN (${statuses.map(() => '?').join(',')})`, ...statuses).map(toRun);

// ---------------------------------------------------------------- approvals
function toApproval(r: Row): Approval {
  return {
    id: r.id, runId: r.run_id, threadId: r.thread_id, toolName: r.tool_name, summary: r.summary,
    arguments: JSON.parse(r.arguments), status: r.status, createdAt: r.created_at, decidedAt: r.decided_at ?? undefined,
  };
}
export function findApproval(runId: string, toolCallId: string) {
  const r = one('SELECT * FROM approvals WHERE run_id = ? AND tool_call_id = ?', runId, toolCallId);
  return r && { ...toApproval(r), note: (r.note as string | null) ?? undefined };
}
export function createApproval(a: { runId: string; threadId: string; userId: string; toolCallId: string; toolName: string; summary: string; arguments: Record<string, unknown> }): Approval {
  const id = newId();
  exec(
    'INSERT INTO approvals (id, run_id, thread_id, user_id, tool_call_id, tool_name, summary, arguments, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, a.runId, a.threadId, a.userId, a.toolCallId, a.toolName, a.summary, JSON.stringify(a.arguments), 'pending', now(),
  );
  return toApproval(one('SELECT * FROM approvals WHERE id = ?', id)!);
}
export function decideApproval(userId: string, id: string, approve: boolean, note?: string): Approval | undefined {
  const r = one(`SELECT * FROM approvals WHERE id = ? AND user_id = ? AND status = 'pending'`, id, userId);
  if (!r) return undefined;
  exec('UPDATE approvals SET status = ?, note = ?, decided_at = ? WHERE id = ?', approve ? 'approved' : 'denied', note ?? null, now(), id);
  return toApproval(one('SELECT * FROM approvals WHERE id = ?', id)!);
}
export const listApprovals = (userId: string, status?: string) =>
  (status
    ? all('SELECT * FROM approvals WHERE user_id = ? AND status = ? ORDER BY created_at DESC', userId, status)
    : all('SELECT * FROM approvals WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', userId)
  ).map(toApproval);
export const pendingApprovalsForRun = (runId: string) =>
  all(`SELECT * FROM approvals WHERE run_id = ? AND status = 'pending'`, runId).map(toApproval);

// ---------------------------------------------------------------- feed
function toFeed(r: Row): FeedItem {
  return {
    id: r.id, kind: r.kind, title: r.title, body: r.body, createdAt: r.created_at, threadId: r.thread_id ?? undefined,
    runId: r.run_id ?? undefined, approvalId: r.approval_id ?? undefined, read: !!r.read,
  };
}
export function addFeed(userId: string, f: { kind: FeedKind; title: string; body: string; threadId?: string; runId?: string; approvalId?: string }): FeedItem {
  const id = newId();
  exec(
    'INSERT INTO feed (id, user_id, kind, title, body, thread_id, run_id, approval_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, userId, f.kind, f.title, f.body, f.threadId ?? null, f.runId ?? null, f.approvalId ?? null, now(),
  );
  return toFeed(one('SELECT * FROM feed WHERE id = ?', id)!);
}
export const listFeed = (userId: string, before?: string) =>
  all('SELECT * FROM feed WHERE user_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT 50', userId, before ?? '9999').map(toFeed);
export const markFeedRead = (userId: string, id: string) => exec('UPDATE feed SET read = 1 WHERE id = ? AND user_id = ?', id, userId);

// ---------------------------------------------------------------- routines
function toRoutine(r: Row): Routine {
  return {
    id: r.id, name: r.name, instruction: r.instruction, schedule: r.schedule, timezone: r.timezone,
    enabled: !!r.enabled, lastRunAt: r.last_run_at ?? undefined,
  };
}
export function createRoutine(userId: string, r: Pick<Routine, 'name' | 'instruction' | 'schedule' | 'timezone'>): Routine {
  const id = newId();
  exec(
    'INSERT INTO routines (id, user_id, name, instruction, schedule, timezone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, userId, r.name, r.instruction, r.schedule, r.timezone, now(),
  );
  return getRoutine(userId, id)!;
}
export const getRoutine = (userId: string, id: string) => {
  const r = one('SELECT * FROM routines WHERE id = ? AND user_id = ?', id, userId); return r && toRoutine(r);
};
export const listRoutines = (userId: string) => all('SELECT * FROM routines WHERE user_id = ? ORDER BY created_at', userId).map(toRoutine);
export const allEnabledRoutines = () =>
  all('SELECT * FROM routines WHERE enabled = 1').map((r) => ({ ...toRoutine(r), userId: r.user_id as string }));
export function updateRoutine(userId: string, id: string, p: Partial<Routine>) {
  const cur = getRoutine(userId, id); if (!cur) return undefined;
  const n = { ...cur, ...p };
  exec(
    'UPDATE routines SET name = ?, instruction = ?, schedule = ?, timezone = ?, enabled = ?, last_run_at = ? WHERE id = ?',
    n.name, n.instruction, n.schedule, n.timezone, n.enabled ? 1 : 0, n.lastRunAt ?? null, id,
  );
  return getRoutine(userId, id);
}
export const deleteRoutine = (userId: string, id: string) => exec('DELETE FROM routines WHERE id = ? AND user_id = ?', id, userId);

// ---------------------------------------------------------------- memory
const toMemory = (r: Row): MemoryItem => ({ id: r.id, text: r.text, createdAt: r.created_at });
export function addMemory(userId: string, text: string): MemoryItem {
  const id = newId(); const t = now();
  exec('INSERT INTO memories (id, user_id, text, created_at) VALUES (?, ?, ?, ?)', id, userId, text, t);
  return { id, text, createdAt: t };
}
export const listMemories = (userId: string, limit = 200) =>
  all('SELECT * FROM memories WHERE user_id = ? ORDER BY created_at DESC LIMIT ?', userId, limit).map(toMemory);
export const searchMemories = (userId: string, q: string) =>
  all(`SELECT * FROM memories WHERE user_id = ? AND text LIKE ? ESCAPE '\\' ORDER BY created_at DESC LIMIT 20`,
    userId, `%${q.replace(/[%_\\]/g, (c) => '\\' + c)}%`).map(toMemory);
export const deleteMemory = (userId: string, id: string) => exec('DELETE FROM memories WHERE id = ? AND user_id = ?', id, userId);

// ---------------------------------------------------------------- devices
export function upsertDevice(userId: string, token: string, platform: string, provider: string) {
  exec(
    'INSERT INTO devices (push_token, user_id, platform, provider, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(push_token) DO UPDATE SET user_id = excluded.user_id',
    token, userId, platform, provider, now(),
  );
}
export const userDevices = (userId: string) =>
  all('SELECT * FROM devices WHERE user_id = ?', userId) as { push_token: string; provider: string; platform: string }[];
export const deleteDevice = (token: string) => exec('DELETE FROM devices WHERE push_token = ?', token);

// ---------------------------------------------------------------- computer log
export function addComputerLog(userId: string, command: string, exitCode: number, output: string) {
  exec('INSERT INTO computer_log (user_id, at, command, exit_code, output) VALUES (?, ?, ?, ?, ?)',
    userId, now(), command, exitCode, output.slice(0, 8000));
}
export const listComputerLog = (userId: string): ComputerLogEntry[] =>
  all('SELECT * FROM computer_log WHERE user_id = ? ORDER BY id DESC LIMIT 100', userId)
    .map((r) => ({ at: r.at, command: r.command, exitCode: r.exit_code, output: r.output }));
