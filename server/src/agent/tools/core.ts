/** Built-in tools every deployment has: memory, notifying the user, routines, web. */
import { config } from '../../config.ts';
import { addFeed, addMemory, createRoutine, searchMemories } from '../../db.ts';
import { publish } from '../../events.ts';
import { notifyUser } from '../../push.ts';
import { scheduleRoutine, validateSchedule } from '../../routines.ts';
import type { FeedKind } from '@open-proactive-agent/protocol';
import { str, type Tool } from './types.ts';

export const remember: Tool = {
  spec: {
    name: 'remember',
    description: 'Save a durable fact about the user (preferences, projects, people, deadlines) to use in future conversations. One fact per call.',
    parameters: { type: 'object', properties: { fact: { type: 'string' } }, required: ['fact'] },
  },
  async run(args, ctx) {
    const m = addMemory(ctx.userId, str(args.fact, 'fact'));
    return `Saved memory ${m.id}.`;
  },
};

export const recall: Tool = {
  spec: {
    name: 'recall',
    description: 'Search saved memories about the user by keyword.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  async run(args, ctx) {
    const found = searchMemories(ctx.userId, str(args.query, 'query'));
    return found.length ? found.map((m) => `- ${m.text}`).join('\n') : 'No matching memories.';
  },
};

export const notify: Tool = {
  spec: {
    name: 'notify',
    description:
      'Post an item to the user\'s feed and send a push notification. Use for things worth their attention: a finding, a completed task, a reminder or an approaching deadline. Do not use for routine chatter.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['finding', 'completed', 'reminder', 'update'] },
        title: { type: 'string', description: 'Short headline, under 80 characters.' },
        body: { type: 'string', description: 'The details, in a few sentences or a short list.' },
      },
      required: ['kind', 'title', 'body'],
    },
  },
  async run(args, ctx) {
    const kind = (['finding', 'completed', 'reminder', 'update'].includes(args.kind as string) ? args.kind : 'update') as FeedKind;
    const item = addFeed(ctx.userId, {
      kind, title: str(args.title, 'title').slice(0, 120), body: String(args.body ?? ''), threadId: ctx.threadId, runId: ctx.runId,
    });
    publish(ctx.userId, { type: 'feed', item });
    await notifyUser(ctx.userId, {
      title: item.title, body: item.body, minimal: 'Your agent has an update for you.', data: { feedId: item.id, threadId: ctx.threadId },
    });
    return 'Posted to the user\'s feed.';
  },
};

export const createRoutineTool: Tool = {
  spec: {
    name: 'create_routine',
    description:
      'Set up recurring proactive work, e.g. "every weekday at 8am, check for new papers on X and notify me of the best 3". Uses a 5-field cron expression in the user\'s timezone.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        instruction: { type: 'string', description: 'What to do each time, written as a full instruction to yourself.' },
        schedule: { type: 'string', description: 'Cron, e.g. "0 8 * * 1-5".' },
        timezone: { type: 'string', description: 'IANA timezone, e.g. "America/Chicago".' },
      },
      required: ['name', 'instruction', 'schedule', 'timezone'],
    },
  },
  needsApproval: (a) => `Create routine "${a.name}" (${a.schedule}, ${a.timezone}): ${String(a.instruction).slice(0, 140)}`,
  async run(args, ctx) {
    const schedule = str(args.schedule, 'schedule');
    const timezone = str(args.timezone, 'timezone');
    validateSchedule(schedule, timezone);
    const r = createRoutine(ctx.userId, { name: str(args.name, 'name'), instruction: str(args.instruction, 'instruction'), schedule, timezone });
    scheduleRoutine({ ...r, userId: ctx.userId });
    return `Routine ${r.id} created.`;
  },
};

// ------------------------------------------------------------------ web

const BLOCKED_HOSTS = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|metadata\.google\.internal)/i;

/** Keep the agent from reaching the server's own private network (SSRF). Use the cloud computer for that. */
export function assertPublicUrl(raw: string): URL {
  const u = new URL(raw);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Only http(s) URLs are allowed');
  if (BLOCKED_HOSTS.test(u.hostname)) throw new Error('That address is on a private network and is blocked');
  return u;
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
}

export const webFetch: Tool = {
  spec: {
    name: 'web_fetch',
    description: 'Fetch a public web page or API (GET) and return its readable text. For pages that need JavaScript or screenshots, use browser_open.',
    parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
  },
  async run(args, ctx) {
    const url = assertPublicUrl(str(args.url, 'url'));
    ctx.activity(`Reading ${url.host}${url.pathname}`);
    const res = await fetch(url, { signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(ctx.signal ? [ctx.signal] : [])]), headers: { 'user-agent': 'OpenProactiveAgent/0.1' } });
    const type = res.headers.get('content-type') ?? '';
    const body = await res.text();
    const text = type.includes('html') ? htmlToText(body) : body;
    return `HTTP ${res.status} ${url}\n\n${text.slice(0, 20_000)}${text.length > 20_000 ? '\n[truncated]' : ''}`;
  },
};

export const webSearch: Tool = {
  spec: {
    name: 'web_search',
    description: 'Search the web. Returns titles, URLs and snippets.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  async run(args, ctx) {
    const q = str(args.query, 'query');
    ctx.activity(`Searching for "${q}"`);
    let results: { title: string; url: string; snippet: string }[] = [];
    if (config.search.provider === 'searxng') {
      const res = await fetch(`${config.search.searxngUrl}/search?format=json&q=${encodeURIComponent(q)}`);
      const j = (await res.json()) as { results: { title: string; url: string; content?: string }[] };
      results = j.results.map((r) => ({ title: r.title, url: r.url, snippet: r.content ?? '' }));
    } else if (config.search.provider === 'brave') {
      const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}`, {
        headers: { 'X-Subscription-Token': config.search.braveKey ?? '', accept: 'application/json' },
      });
      const j = (await res.json()) as { web?: { results: { title: string; url: string; description?: string }[] } };
      results = (j.web?.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: r.description ?? '' }));
    }
    return results.slice(0, 8).map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join('\n') || 'No results.';
  },
};

export const httpRequest: Tool = {
  spec: {
    name: 'http_request',
    description: 'Make an HTTP request that changes something (POST/PUT/PATCH/DELETE) to a public API. Always asks the user first.',
    parameters: {
      type: 'object',
      properties: {
        method: { type: 'string', enum: ['POST', 'PUT', 'PATCH', 'DELETE'] },
        url: { type: 'string' },
        headers: { type: 'object', additionalProperties: { type: 'string' } },
        body: { type: 'string' },
      },
      required: ['method', 'url'],
    },
  },
  needsApproval: (a) => `${a.method} ${a.url}${a.body ? ` with body: ${String(a.body).slice(0, 120)}` : ''}`,
  async run(args) {
    const url = assertPublicUrl(str(args.url, 'url'));
    const res = await fetch(url, {
      method: str(args.method, 'method'), headers: (args.headers as Record<string, string>) ?? {},
      body: typeof args.body === 'string' ? args.body : undefined, signal: AbortSignal.timeout(30_000),
    });
    return `HTTP ${res.status}\n${(await res.text()).slice(0, 10_000)}`;
  },
};
