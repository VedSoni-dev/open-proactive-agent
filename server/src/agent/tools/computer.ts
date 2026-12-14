/** Tools that act on the user's isolated cloud computer (Docker container). */
import { browse, readFile, runCommand, writeFile } from '../../computer/docker.ts';
import { str, type Tool } from './types.ts';

export const computerRun: Tool = {
  spec: {
    name: 'computer_run',
    description:
      'Run a bash command on your own isolated Linux computer (working directory /workspace, persists between tasks). Has python3, node, git, curl, jq, pandoc, pdf tools. Use it to download, analyze, convert, and organize files.',
    parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
  },
  async run(args, ctx) {
    const command = str(args.command, 'command');
    ctx.activity(`Running: ${command.slice(0, 80)}`);
    const r = await runCommand(ctx.userId, command);
    return `exit ${r.exitCode}\n${r.output.slice(0, 15_000)}`;
  },
};

export const computerReadFile: Tool = {
  spec: {
    name: 'computer_read_file',
    description: 'Read a text file from /workspace on your computer.',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  },
  async run(args, ctx) {
    const buf = await readFile(ctx.userId, str(args.path, 'path'));
    const text = buf.toString('utf8');
    return text.length > 30_000 ? `${text.slice(0, 30_000)}\n[truncated, ${text.length} chars]` : text;
  },
};

export const computerWriteFile: Tool = {
  spec: {
    name: 'computer_write_file',
    description: 'Create or overwrite a text file under /workspace on your computer (folders are created).',
    parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
  },
  async run(args, ctx) {
    const path = str(args.path, 'path');
    ctx.activity(`Writing ${path}`);
    await writeFile(ctx.userId, path, String(args.content ?? ''));
    return `Wrote ${path}.`;
  },
};

export const browserOpen: Tool = {
  spec: {
    name: 'browser_open',
    description: 'Open a URL in the headless Chromium on your computer. Returns the rendered page text and saves a screenshot the user can see in the app.',
    parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
  },
  async run(args, ctx) {
    const url = str(args.url, 'url');
    ctx.activity(`Browsing ${url}`);
    const r = await browse(ctx.userId, url);
    return `${r.title}\n${r.url}\n(screenshot: ${r.screenshot})\n\n${r.text.slice(0, 20_000)}`;
  },
};
