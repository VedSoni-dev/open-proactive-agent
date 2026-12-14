/**
 * Connect your organization's systems through MCP (Model Context Protocol) servers:
 * Slack, Google Drive, Canvas, Jira, GitHub, a database, an internal API... anything with an MCP server.
 *
 * Configure them in the file MCP_CONFIG points to (see mcp.example.json). These are org-wide connections
 * using service credentials; every user's agent shares them. Per-user OAuth to each service is on the roadmap.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { config, type McpServerConfig } from '../../config.ts';
import type { Tool } from './types.ts';

const clients = new Map<string, Client>();
let tools: Tool[] = [];

const toolName = (server: string, tool: string) => `${server}__${tool}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);

function approvalFor(cfg: McpServerConfig, name: string, readOnly: boolean): boolean {
  const a = cfg.approval ?? 'auto';
  if (a === 'always') return true;
  if (a === 'never') return false;
  if (a === 'auto') return !readOnly;
  return !a.allow.includes(name);
}

async function connect(name: string, cfg: McpServerConfig): Promise<Client> {
  const client = new Client({ name: 'open-proactive-agent', version: '0.1.0' });
  if (cfg.url) {
    await client.connect(new StreamableHTTPClientTransport(new URL(cfg.url), { requestInit: { headers: cfg.headers ?? {} } }));
  } else if (cfg.command) {
    await client.connect(new StdioClientTransport({
      command: cfg.command, args: cfg.args ?? [],
      env: { ...(process.env as Record<string, string>), ...(cfg.env ?? {}) },
    }));
  } else throw new Error(`MCP server "${name}" needs "url" or "command"`);
  return client;
}

/** Connect to every configured MCP server and load its tools. A server that fails is logged and skipped. */
export async function loadMcpTools(): Promise<void> {
  const loaded: Tool[] = [];
  for (const [server, cfg] of Object.entries(config.mcpServers)) {
    try {
      const client = await connect(server, cfg);
      clients.set(server, client);
      const { tools: list } = await client.listTools();
      for (const t of list) {
        const needs = approvalFor(cfg, t.name, t.annotations?.readOnlyHint === true);
        loaded.push({
          spec: {
            name: toolName(server, t.name),
            description: `[${server}] ${t.description ?? t.name}`.slice(0, 1000),
            parameters: (t.inputSchema as Record<string, unknown>) ?? { type: 'object', properties: {} },
          },
          needsApproval: needs ? (args) => `${server}: ${t.name} ${JSON.stringify(args).slice(0, 160)}` : undefined,
          async run(args, ctx) {
            ctx.activity(`Using ${server}: ${t.name}`);
            const r = await client.callTool({ name: t.name, arguments: args });
            const content = (r.content as { type: string; text?: string }[] | undefined) ?? [];
            const text = content.map((c) => (c.type === 'text' ? c.text : `[${c.type}]`)).join('\n');
            return (r.isError ? 'ERROR: ' : '') + text.slice(0, 20_000);
          },
        });
      }
      console.log(`[mcp] ${server}: ${list.length} tools`);
    } catch (err) {
      console.warn(`[mcp] ${server} unavailable: ${(err as Error).message}`);
    }
  }
  tools = loaded;
}

export const mcpTools = () => tools;

export async function closeMcp() {
  await Promise.allSettled([...clients.values()].map((c) => c.close()));
}
