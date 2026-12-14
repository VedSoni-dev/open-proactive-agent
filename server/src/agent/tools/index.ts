import { config } from '../../config.ts';
import { computerEnabled } from '../../computer/docker.ts';
import { browserOpen, computerReadFile, computerRun, computerWriteFile } from './computer.ts';
import { createRoutineTool, httpRequest, notify, recall, remember, webFetch, webSearch } from './core.ts';
import { mcpTools } from './mcp.ts';
import type { Tool } from './types.ts';

/** Every tool the agent may use on this deployment. Add your own here. */
export function availableTools(): Tool[] {
  const list: Tool[] = [remember, recall, notify, createRoutineTool, webFetch];
  if (config.search.provider !== 'none') list.push(webSearch);
  if (config.allowHttpWrites) list.push(httpRequest);
  if (computerEnabled()) list.push(computerRun, computerReadFile, computerWriteFile, browserOpen);
  list.push(...mcpTools());
  return list;
}

export type { Tool, ToolContext } from './types.ts';
