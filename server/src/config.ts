/**
 * All configuration comes from environment variables (see ../../.env.example).
 * Read once at startup; everything else imports `config`.
 */
import { readFileSync, existsSync } from 'node:fs';

function env(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}
function required(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`Missing required environment variable ${name} (see .env.example)`);
  return v;
}
function bool(name: string, fallback = false): boolean {
  const v = env(name);
  if (v === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}
function int(name: string, fallback: number): number {
  const v = env(name);
  const n = v === undefined ? NaN : Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}
function list(name: string): string[] {
  return (env(name) ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

export type InferenceProvider = 'openai' | 'anthropic';

export interface McpServerConfig {
  /** stdio server */
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  /** Streamable HTTP server */
  url?: string;
  headers?: Record<string, string>;
  /**
   * Which tools need the user's approval before each call.
   * "auto" (default): tools that declare readOnlyHint run freely, everything else asks.
   * "always" / "never", or an explicit list of tool names that may run without asking.
   */
  approval?: 'auto' | 'always' | 'never' | { allow: string[] };
}

function loadMcp(): Record<string, McpServerConfig> {
  const path = env('MCP_CONFIG');
  if (!path) return {};
  if (!existsSync(path)) throw new Error(`MCP_CONFIG points to ${path}, which does not exist`);
  // ${VAR} in the file is replaced with the environment variable, so secrets stay out of the file.
  const raw = readFileSync(path, 'utf8').replace(/\$\{(\w+)\}/g, (_, k: string) => JSON.stringify(process.env[k] ?? '').slice(1, -1));
  const parsed = JSON.parse(raw) as { mcpServers?: Record<string, McpServerConfig> };
  return parsed.mcpServers ?? {};
}

const publicUrl = (env('PUBLIC_URL', `http://localhost:${int('PORT', 8787)}`) as string).replace(/\/$/, '');

export const config = {
  port: int('PORT', 8787),
  publicUrl,
  dataDir: env('DATA_DIR', './data') as string,
  production: env('NODE_ENV') === 'production',

  org: {
    name: env('ORG_NAME', 'Open Proactive Agent') as string,
    logoUrl: env('ORG_LOGO_URL'),
    accentColor: env('ORG_ACCENT_COLOR'),
    /** Extra instructions appended to the agent's system prompt (policies, tone, what the org cares about). */
    instructions: env('ORG_INSTRUCTIONS', '') as string,
  },

  inference: {
    provider: (env('INFERENCE_PROVIDER', 'openai') as InferenceProvider),
    baseUrl: (env('INFERENCE_BASE_URL', 'https://api.openai.com/v1') as string).replace(/\/$/, ''),
    apiKey: env('INFERENCE_API_KEY', '') as string,
    model: env('INFERENCE_MODEL', 'gpt-4.1') as string,
    maxTokens: int('INFERENCE_MAX_TOKENS', 4096),
    /** Extra headers some gateways need, as JSON: {"X-Org": "abc"} */
    extraHeaders: JSON.parse(env('INFERENCE_EXTRA_HEADERS', '{}') as string) as Record<string, string>,
  },

  agent: {
    maxStepsPerRun: int('AGENT_MAX_STEPS', 30),
    maxConcurrentRuns: int('AGENT_MAX_CONCURRENT_RUNS', 4),
  },

  auth: {
    sessionDays: int('SESSION_DAYS', 30),
    /** Restrict sign-in to these email domains (comma-separated). Empty = anyone the IdP lets through. */
    allowedDomains: list('ALLOWED_EMAIL_DOMAINS'),
    oidc: env('OIDC_ISSUER')
      ? {
          issuer: required('OIDC_ISSUER').replace(/\/$/, ''),
          clientId: required('OIDC_CLIENT_ID'),
          /** Extra accepted `aud` values, e.g. a web client id. */
          extraAudiences: list('OIDC_EXTRA_AUDIENCES'),
          scopes: list('OIDC_SCOPES').length ? list('OIDC_SCOPES') : ['openid', 'profile', 'email', 'offline_access'],
          label: env('OIDC_LABEL', 'Sign in with your organization') as string,
        }
      : undefined,
    proxy: env('PROXY_AUTH')
      ? {
          kind: env('PROXY_AUTH') as 'cloudflare' | 'header',
          label: env('PROXY_LABEL', 'Sign in') as string,
          cloudflare: {
            teamDomain: (env('CF_ACCESS_TEAM_DOMAIN', '') as string).replace(/\/$/, ''),
            aud: list('CF_ACCESS_AUD'),
          },
          header: {
            emailHeader: (env('PROXY_EMAIL_HEADER', 'x-forwarded-email') as string).toLowerCase(),
            nameHeader: env('PROXY_NAME_HEADER')?.toLowerCase(),
            /** The proxy must send this header with this value, so a request that bypassed the proxy is refused. */
            secretHeader: env('PROXY_SECRET_HEADER')?.toLowerCase(),
            secret: env('PROXY_SECRET'),
            /** Trust the headers on connections from 127.0.0.1 (proxy on the same host, e.g. `tailscale serve`). */
            trustLocalhost: bool('PROXY_TRUST_LOCALHOST'),
          },
        }
      : undefined,
    dev: bool('DEV_AUTH'),
    /** Where the proxy login may send the token back to. The app scheme is always allowed. */
    redirectAllowlist: [
      `${env('APP_SCHEME', 'openproactiveagent')}://`,
      `${publicUrl}/`,
      // Expo Go during development only.
      ...(env('NODE_ENV') === 'production' ? [] : ['exp://']),
      ...list('AUTH_REDIRECT_ALLOWLIST'),
    ],
  },

  push: {
    provider: env('PUSH_PROVIDER', 'expo') as 'expo' | 'none',
    /** "minimal" sends "Your agent needs you" with no details; "full" includes the title and first line. */
    privacy: env('PUSH_PRIVACY', 'minimal') as 'minimal' | 'full',
    expoAccessToken: env('EXPO_ACCESS_TOKEN'),
  },

  computer: {
    driver: env('COMPUTER_DRIVER', 'none') as 'docker' | 'none',
    image: env('COMPUTER_IMAGE', 'opa-computer:latest') as string,
    /** Docker runtime, e.g. "runsc" for gVisor. Empty = Docker's default. */
    runtime: env('COMPUTER_RUNTIME'),
    network: env('COMPUTER_NETWORK', 'bridge') as string,
    memory: env('COMPUTER_MEMORY', '2g') as string,
    cpus: env('COMPUTER_CPUS', '1') as string,
    commandTimeoutSec: int('COMPUTER_COMMAND_TIMEOUT', 120),
    /** Stop idle computers after this many minutes. */
    idleMinutes: int('COMPUTER_IDLE_MINUTES', 30),
  },

  search: {
    provider: env('SEARCH_PROVIDER', 'none') as 'searxng' | 'brave' | 'none',
    searxngUrl: env('SEARXNG_URL'),
    braveKey: env('BRAVE_API_KEY'),
  },

  /** Let the agent make non-GET HTTP requests (always behind an approval). */
  allowHttpWrites: bool('AGENT_HTTP_WRITES'),

  mcpServers: loadMcp(),
};

export type Config = typeof config;
