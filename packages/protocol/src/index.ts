/**
 * The Open Proactive Agent wire protocol: everything the mobile/web app and the server say to each other.
 * Types only, no runtime code, so both sides can import it without pulling in dependencies.
 *
 * Bump PROTOCOL_VERSION when a change would break an older app talking to a newer server.
 */
export const PROTOCOL_VERSION = 1;

// ---------------------------------------------------------------------------
// Discovery: GET /.well-known/open-proactive-agent.json  (no auth)
// The app fetches this after the user scans a QR code or types a deployment URL.
// ---------------------------------------------------------------------------

export interface Discovery {
  protocol: number;
  /** Display name of the deployment, e.g. "Texas A&M Agents" or "Ved's Open Proactive Agent". */
  name: string;
  /** Absolute URL of a square logo (PNG/SVG), optional. */
  logoUrl?: string;
  /** Brand colour as #RRGGBB, optional. */
  accentColor?: string;
  /** Canonical base URL of the API, e.g. https://agents.example.edu */
  apiBase: string;
  auth: AuthMethod[];
  features: {
    computer: boolean;
    routines: boolean;
    push: boolean;
  };
}

export type AuthMethod =
  | {
      /** Standard OpenID Connect with PKCE: Entra ID, Okta, Google Workspace, Keycloak, Auth0, Shibboleth via an OIDC bridge... */
      type: 'oidc';
      label: string;
      issuer: string;
      clientId: string;
      scopes: string[];
    }
  | {
      /**
       * The deployment sits behind an identity-aware proxy (Cloudflare Access, Tailscale, oauth2-proxy, Pomerium, Google IAP).
       * The app opens `startUrl` in a browser session; the proxy signs the user in, then the server
       * redirects back to `openproactiveagent://auth?token=...` with an Open Proactive Agent session token.
       */
      type: 'proxy';
      label: string;
      startUrl: string;
    }
  | {
      /** Local development only. Never enable on a deployment other people use. */
      type: 'dev';
      label: string;
    };

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/** POST /auth/oidc  — the app sends the IdP's ID token; the server verifies it and returns a session. */
export interface OidcExchangeRequest {
  idToken: string;
}

/** POST /auth/dev */
export interface DevLoginRequest {
  email: string;
  name?: string;
}

export interface Session {
  token: string;
  expiresAt: string; // ISO 8601
  user: User;
}

export interface User {
  id: string;
  email: string;
  name: string;
}

// ---------------------------------------------------------------------------
// Feed: GET /api/feed?before=<iso>   — what the agent did, found, or needs.
// ---------------------------------------------------------------------------

export type FeedKind = 'update' | 'finding' | 'completed' | 'reminder' | 'approval' | 'error';

export interface FeedItem {
  id: string;
  kind: FeedKind;
  title: string;
  body: string;
  createdAt: string;
  /** Links the item to the thread/run it came from, when there is one. */
  threadId?: string;
  runId?: string;
  approvalId?: string;
  read: boolean;
}

// ---------------------------------------------------------------------------
// Threads & messages: talk to your agent and delegate tasks.
// ---------------------------------------------------------------------------

export interface Thread {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Status of the most recent run on this thread. */
  status: RunStatus | 'idle';
}

export type Role = 'user' | 'assistant' | 'tool';

export interface Message {
  id: string;
  threadId: string;
  role: Role;
  /** Plain text for user/assistant; a short summary for tool results. */
  text: string;
  /** Present on assistant messages that called tools. */
  toolCalls?: ToolCall[];
  /** Present on tool messages. */
  toolCallId?: string;
  toolName?: string;
  createdAt: string;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

/** POST /api/threads  { text }  → creates a thread and starts a run. */
export interface CreateThreadRequest {
  text: string;
}

/** POST /api/threads/:id/messages  { text }  → appends and starts a run. */
export interface SendMessageRequest {
  text: string;
}

export interface StartRunResponse {
  thread: Thread;
  run: Run;
}

// ---------------------------------------------------------------------------
// Runs: background work you can watch, pause, and approve.
// ---------------------------------------------------------------------------

export type RunStatus = 'queued' | 'running' | 'waiting_approval' | 'paused' | 'done' | 'failed' | 'cancelled';

export interface Run {
  id: string;
  threadId: string;
  status: RunStatus;
  /** What started it: the user, or a routine. */
  trigger: 'user' | 'routine';
  routineId?: string;
  /** Last thing the agent reported doing, e.g. "Reading arxiv.org/abs/2501.01234". */
  activity?: string;
  error?: string;
  startedAt: string;
  finishedAt?: string;
  steps: number;
}

/** POST /api/runs/:id/pause | /resume | /cancel  → Run */

// ---------------------------------------------------------------------------
// Approvals: the agent asks before it does anything with side effects.
// ---------------------------------------------------------------------------

export interface Approval {
  id: string;
  runId: string;
  threadId: string;
  toolName: string;
  /** Human-readable summary, e.g. "Send email to dean@tamu.edu: 'Draft agenda'". */
  summary: string;
  arguments: Record<string, unknown>;
  status: 'pending' | 'approved' | 'denied';
  createdAt: string;
  decidedAt?: string;
}

/** POST /api/approvals/:id  */
export interface DecideApprovalRequest {
  approve: boolean;
  /** Optional note passed back to the agent, e.g. "Use the shorter version". */
  note?: string;
}

// ---------------------------------------------------------------------------
// Routines: proactive work on a schedule.
// ---------------------------------------------------------------------------

export interface Routine {
  id: string;
  name: string;
  /** Instruction the agent runs each time, e.g. "Find new papers on retrieval-augmented generation and summarize the top 3". */
  instruction: string;
  /** 5-field cron expression in the user's timezone, e.g. "0 8 * * 1-5". */
  schedule: string;
  timezone: string;
  enabled: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
}

export type CreateRoutineRequest = Pick<Routine, 'name' | 'instruction' | 'schedule' | 'timezone'>;
export type UpdateRoutineRequest = Partial<CreateRoutineRequest & { enabled: boolean }>;

// ---------------------------------------------------------------------------
// Cloud computer: inspect the agent's isolated workspace.
// ---------------------------------------------------------------------------

export interface ComputerStatus {
  enabled: boolean;
  state: 'off' | 'starting' | 'running' | 'error';
  /** Most recent browser screenshot, if any: GET /api/computer/files/raw?path=... */
  lastScreenshotPath?: string;
  /** Last URL the agent's browser visited. */
  lastUrl?: string;
}

export interface ComputerFile {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  modifiedAt: string;
}

/** GET /api/computer/log  — recent commands the agent ran and their (truncated) output. */
export interface ComputerLogEntry {
  at: string;
  command: string;
  exitCode: number;
  output: string;
}

// ---------------------------------------------------------------------------
// Memory: things the agent keeps about you between conversations.
// ---------------------------------------------------------------------------

export interface MemoryItem {
  id: string;
  text: string;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Devices & push
// ---------------------------------------------------------------------------

/** POST /api/devices */
export interface RegisterDeviceRequest {
  /** Expo push token ("ExponentPushToken[...]"), or a raw APNs/FCM token when the server sends directly. */
  pushToken: string;
  platform: 'ios' | 'android' | 'web';
  provider: 'expo' | 'apns' | 'fcm';
}

// ---------------------------------------------------------------------------
// Live events: GET /api/events  (Server-Sent Events, `?token=` accepted for EventSource)
// ---------------------------------------------------------------------------

export type ServerEvent =
  | { type: 'feed'; item: FeedItem }
  | { type: 'run'; run: Run }
  | { type: 'message'; message: Message }
  | { type: 'approval'; approval: Approval }
  | { type: 'computer'; status: ComputerStatus };

export interface ApiError {
  error: string;
  detail?: string;
}
