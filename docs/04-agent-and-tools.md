# 4. The agent and its tools

## The loop

Every task is a **run** on a **thread**. A run lives on the server, in the database, so it keeps going when the phone is closed and survives a restart (`server/src/agent/runner.ts`).

```
user message ─► model ─► tool calls? ──no──► final answer ─► run done (feed + push if it took a while)
                  ▲          │yes
                  │          ▼
                  │    needs approval? ──yes──► approval card + push ─► (wait, minutes or days)
                  │          │no                                          │approve / deny + note
                  │          ▼                                            ▼
                  └──── tool result ◄───────────────────────────── run the tool / tell the model "declined"
```

- **Idempotent.** On resume, the runner looks for tool calls with no result yet and continues from there. Nothing is held in memory that matters.
- **Pause / resume / cancel** from the app's **Work** tab at any point.
- **Limits:** `AGENT_MAX_STEPS` model calls per run (default 30), `AGENT_MAX_CONCURRENT_RUNS` on the server (default 4).
- **Context:** the system prompt, the person's saved memories, and the last 80 messages of the thread.
- **Org policy:** `ORG_INSTRUCTIONS` is appended to every agent's instructions, e.g. "Never share student records outside the university" or "Cite sources with links".

## Built-in tools

| Tool | Approval | What it does |
|---|---|---|
| `remember`, `recall` | no | The person's long-term memory. They can see and delete it in Settings |
| `notify` | no | Posts to the feed and sends a push: the agent's voice when you're away |
| `create_routine` | **yes** | Sets up recurring proactive work |
| `web_fetch` | no | GET a public page as text. Private/internal addresses are blocked |
| `web_search` | no | With `SEARCH_PROVIDER=searxng` (self-hosted) or `brave` |
| `http_request` | **yes** | POST/PUT/PATCH/DELETE to public APIs. Off unless `AGENT_HTTP_WRITES=1` |
| `computer_run`, `computer_read_file`, `computer_write_file`, `browser_open` | no | The person's own sandbox ([guide 6](06-cloud-computer.md)) |

The rule of thumb for approvals: **reading is free, anything with an effect outside the sandbox asks first.**

## Connect your org's systems with MCP

[MCP](https://modelcontextprotocol.io) servers expose tools from Slack, Google Drive, Microsoft 365, Canvas, Jira, GitHub, Notion, databases and internal APIs. Open Proactive Agent is an MCP client: list servers in a JSON file and point `MCP_CONFIG` at it.

```json
{
  "mcpServers": {
    "canvas":  { "url": "https://mcp.internal.example.edu/canvas", "headers": { "Authorization": "Bearer ${CANVAS_TOKEN}" } },
    "slack":   { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-slack"],
                 "env": { "SLACK_BOT_TOKEN": "${SLACK_BOT_TOKEN}", "SLACK_TEAM_ID": "T0000" },
                 "approval": { "allow": ["slack_list_channels", "slack_get_channel_history"] } }
  }
}
```

- `url` for Streamable HTTP servers, `command`/`args`/`env` for stdio servers.
- `${VAR}` is replaced from the server's environment, so secrets stay out of the file.
- **`approval`** decides which tools ask first:
  - `"auto"` (default): tools that declare themselves read-only (`readOnlyHint`) run freely; everything else asks.
  - `{ "allow": [...] }`: only the listed tools run without asking. Safest for servers that don't annotate.
  - `"always"` / `"never"`.
- Tool names reach the model as `server__tool`. See `mcp.example.json`.

**Important limitation:** these connections use **one service credential for the whole deployment**, so every person's agent can see what that credential can see. Use them for org-wide, non-personal data (a shared drive, public channels, a course catalog), or run one deployment per team. Per-person OAuth to each service is the top item on the [roadmap](roadmap.md).

## Add your own tool

A tool is a spec plus a `run` function (`server/src/agent/tools/types.ts`):

```ts
// server/src/agent/tools/library.ts
import { str, type Tool } from './types.ts';

export const librarySearch: Tool = {
  spec: {
    name: 'library_search',
    description: 'Search the university library catalog. Returns titles, authors and call numbers.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  async run(args, ctx) {
    ctx.activity(`Searching the catalog for "${args.query}"`);      // shows live in the app
    const res = await fetch(`https://catalog.example.edu/api?q=${encodeURIComponent(str(args.query, 'query'))}`);
    return JSON.stringify(await res.json()).slice(0, 10_000);
  },
};
```

Register it in `availableTools()` in `server/src/agent/tools/index.ts`. Add `needsApproval: (args) => 'one-line summary'` if it has side effects. The summary is exactly what the person sees on the approval card, so make it specific: *"Email dean@example.edu: 'Draft agenda for Friday'"*, not *"send_email"*.

## Prompt injection

Web pages, files, emails and tool results can contain text written to manipulate the agent. Open Proactive Agent's defences: the system prompt tells the model that content is data; side effects need a human's approval showing exactly what will happen; `web_fetch` can't reach private networks; the computer is a sandbox. **Don't** set `approval: "never"` on tools that send, post, delete or pay. See [security](09-security.md).

Next: [proactive routines](05-proactive.md).
