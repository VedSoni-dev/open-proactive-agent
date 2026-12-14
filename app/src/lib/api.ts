import type {
  ApiError,
  Approval,
  ComputerFile,
  ComputerLogEntry,
  ComputerStatus,
  CreateRoutineRequest,
  Discovery,
  FeedItem,
  MemoryItem,
  Message,
  RegisterDeviceRequest,
  Routine,
  Run,
  Session,
  StartRunResponse,
  Thread,
  UpdateRoutineRequest,
  User,
} from '@open-proactive-agent/protocol';
import { PROTOCOL_VERSION } from '@open-proactive-agent/protocol';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Turns what the user typed or scanned into a clean https base URL. */
export function normalizeDeploymentUrl(input: string): string {
  let s = input.trim();
  const m = s.match(/^[a-z0-9+.-]+:\/\/connect\?(.*)$/i);
  if (m) {
    const u = new URLSearchParams(m[1]).get('url');
    if (u) s = u;
  }
  if (!/^https?:\/\//i.test(s)) {
    // Bare hostnames are https unless they look local.
    s = (/^(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(s) ? 'http://' : 'https://') + s;
  }
  return s.replace(/\/+$/, '');
}

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = JSON.parse(text) as ApiError;
      if (body.error) msg = body.detail ? `${body.error}: ${body.detail}` : body.error;
    } catch {
      /* not JSON */
    }
    throw new HttpError(res.status, msg);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function fetchDiscovery(url: string): Promise<Discovery> {
  const res = await fetch(`${url}/.well-known/open-proactive-agent.json`, { headers: { Accept: 'application/json' } });
  const d = await readJson<Discovery>(res);
  if (!d || typeof d.apiBase !== 'string' || !Array.isArray(d.auth)) {
    throw new Error("That address answered, but it isn't an Open Proactive Agent deployment.");
  }
  if (d.protocol > PROTOCOL_VERSION) {
    throw new Error('This deployment needs a newer version of the app. Please update.');
  }
  return d;
}

export async function devLogin(apiBase: string, email: string, name?: string): Promise<Session> {
  const res = await fetch(`${apiBase}/auth/dev`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name }),
  });
  return readJson<Session>(res);
}

export async function oidcExchange(apiBase: string, idToken: string): Promise<Session> {
  const res = await fetch(`${apiBase}/auth/oidc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  return readJson<Session>(res);
}

export async function fetchMe(apiBase: string, token: string): Promise<User> {
  const res = await fetch(`${apiBase}/api/me`, { headers: { Authorization: `Bearer ${token}` } });
  return readJson<User>(res);
}

/** Authenticated client for one deployment + session. */
export class Api {
  constructor(public base: string, public token: string, private onUnauthorized: () => void) {}

  get authHeaders() {
    return { Authorization: `Bearer ${this.token}` };
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        ...this.authHeaders,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) this.onUnauthorized();
    return readJson<T>(res);
  }

  me = () => this.request<User>('GET', '/api/me');
  signOut = () => this.request<void>('DELETE', '/api/session');

  feed = (before?: string) => this.request<FeedItem[]>('GET', `/api/feed${before ? `?before=${encodeURIComponent(before)}` : ''}`);
  markRead = (id: string) => this.request<void>('POST', `/api/feed/${id}/read`);

  threads = () => this.request<Thread[]>('GET', '/api/threads');
  createThread = (text: string) => this.request<StartRunResponse>('POST', '/api/threads', { text });
  messages = (threadId: string) => this.request<Message[]>('GET', `/api/threads/${threadId}/messages`);
  send = (threadId: string, text: string) => this.request<StartRunResponse>('POST', `/api/threads/${threadId}/messages`, { text });

  runs = (active = true) => this.request<Run[]>('GET', `/api/runs${active ? '?active=1' : ''}`);
  runAction = (id: string, action: 'pause' | 'resume' | 'cancel') => this.request<Run>('POST', `/api/runs/${id}/${action}`);

  approvals = (status: 'pending' | 'all' = 'pending') => this.request<Approval[]>('GET', `/api/approvals?status=${status}`);
  decide = (id: string, approve: boolean, note?: string) => this.request<Approval>('POST', `/api/approvals/${id}`, { approve, note });

  routines = () => this.request<Routine[]>('GET', '/api/routines');
  createRoutine = (r: CreateRoutineRequest) => this.request<Routine>('POST', '/api/routines', r);
  updateRoutine = (id: string, r: UpdateRoutineRequest) => this.request<Routine>('PATCH', `/api/routines/${id}`, r);
  deleteRoutine = (id: string) => this.request<void>('DELETE', `/api/routines/${id}`);
  /** Start a routine now instead of waiting for its schedule. */
  runRoutineNow = (id: string) => this.request<Run>('POST', `/api/routines/${id}/run`);

  computer = () => this.request<ComputerStatus>('GET', '/api/computer');
  files = (path = '') => this.request<ComputerFile[]>('GET', `/api/computer/files?path=${encodeURIComponent(path)}`);
  rawUrl = (path: string) => `${this.base}/api/computer/files/raw?path=${encodeURIComponent(path)}`;
  computerLog = () => this.request<ComputerLogEntry[]>('GET', '/api/computer/log');

  memory = () => this.request<MemoryItem[]>('GET', '/api/memory');
  forget = (id: string) => this.request<void>('DELETE', `/api/memory/${id}`);

  registerDevice = (d: RegisterDeviceRequest) => this.request<void>('POST', '/api/devices', d);
}
