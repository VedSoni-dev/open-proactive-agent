/**
 * The agent's cloud computer: one isolated Docker container per user, with a persistent /workspace volume,
 * a shell, Python, and a headless Chromium (see deploy/computer/Dockerfile).
 *
 * Security notes (read docs/06-cloud-computer.md):
 * - The server talks to Docker through the `docker` CLI, so it needs access to the Docker socket.
 *   Access to the socket is root on the host: run the server on a host dedicated to Open Proactive Agent.
 * - Set COMPUTER_RUNTIME=runsc (gVisor) for a stronger sandbox, and COMPUTER_NETWORK to a network
 *   with egress rules if the agent should only reach certain sites.
 * - Commands are passed to `docker exec` as an argument array; nothing goes through a host shell.
 */
import { execFile } from 'node:child_process';
import { posix } from 'node:path';
import { config } from '../config.ts';
import { addComputerLog } from '../db.ts';
import { publish } from '../events.ts';
import type { ComputerFile, ComputerStatus } from '@open-proactive-agent/protocol';

const WORKSPACE = '/workspace';
const lastSeen = new Map<string, number>();
const lastBrowse = new Map<string, { url: string; screenshot: string }>();

interface ExecResult { code: number; stdout: Buffer; stderr: string }

function docker(args: string[], opts: { timeoutSec?: number; input?: string } = {}): Promise<ExecResult> {
  return new Promise((resolve) => {
    const child = execFile(
      'docker', args,
      { encoding: 'buffer', maxBuffer: 32 * 1024 * 1024, timeout: (opts.timeoutSec ?? 60) * 1000 },
      (err, stdout, stderr) => {
        const code = err ? (typeof (err as any).code === 'number' ? (err as any).code : 124) : 0;
        resolve({ code, stdout: stdout as Buffer, stderr: (stderr as Buffer).toString('utf8') });
      },
    );
    if (opts.input !== undefined) { child.stdin?.write(opts.input); child.stdin?.end(); }
  });
}

/** User ids are UUIDs; keep container names predictable and safe. */
const containerName = (userId: string) => `opa-computer-${userId.replace(/[^a-zA-Z0-9-]/g, '')}`;

export const computerEnabled = () => config.computer.driver === 'docker';

export function resolveWorkspacePath(p: string): string {
  const abs = posix.normalize(posix.isAbsolute(p) ? p : posix.join(WORKSPACE, p));
  if (abs !== WORKSPACE && !abs.startsWith(WORKSPACE + '/')) throw new Error(`Path must be inside ${WORKSPACE}`);
  return abs;
}

async function state(userId: string): Promise<'off' | 'running'> {
  const r = await docker(['inspect', '-f', '{{.State.Running}}', containerName(userId)]);
  return r.code === 0 && r.stdout.toString().trim() === 'true' ? 'running' : 'off';
}

export async function ensureComputer(userId: string): Promise<void> {
  if (!computerEnabled()) throw new Error('The cloud computer is not enabled on this deployment (COMPUTER_DRIVER=none).');
  lastSeen.set(userId, Date.now());
  if ((await state(userId)) === 'running') return;
  const name = containerName(userId);
  publish(userId, { type: 'computer', status: { enabled: true, state: 'starting' } });
  const start = await docker(['start', name]);
  if (start.code === 0) return;
  const args = [
    'run', '-d', '--name', name,
    '--label', 'opa=computer',
    '--hostname', 'computer',
    '--memory', config.computer.memory, '--cpus', config.computer.cpus,
    '--pids-limit', '512',
    '--security-opt', 'no-new-privileges',
    '--cap-drop', 'ALL',
    '--network', config.computer.network,
    '-v', `${name}-home:${WORKSPACE}`,
    ...(config.computer.runtime ? ['--runtime', config.computer.runtime] : []),
    config.computer.image,
  ];
  const r = await docker(args, { timeoutSec: 180 });
  if (r.code !== 0) {
    publish(userId, { type: 'computer', status: { enabled: true, state: 'error' } });
    throw new Error(`Could not start the cloud computer: ${r.stderr.trim().slice(0, 400)}. Did you build the image? (npm run computer:build)`);
  }
}

export async function runCommand(userId: string, command: string): Promise<{ exitCode: number; output: string }> {
  await ensureComputer(userId);
  const r = await docker(
    ['exec', '-w', WORKSPACE, containerName(userId), 'bash', '-lc', command],
    { timeoutSec: config.computer.commandTimeoutSec },
  );
  const output = (r.stdout.toString('utf8') + (r.stderr ? `\n${r.stderr}` : '')).trim();
  const exitCode = r.code === 124 ? 124 : r.code;
  const shown = exitCode === 124 ? `${output}\n[timed out after ${config.computer.commandTimeoutSec}s]` : output;
  addComputerLog(userId, command, exitCode, shown);
  return { exitCode, output: shown };
}

export async function readFile(userId: string, path: string): Promise<Buffer> {
  await ensureComputer(userId);
  const r = await docker(['exec', containerName(userId), 'cat', '--', resolveWorkspacePath(path)]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `Could not read ${path}`);
  return r.stdout;
}

export async function writeFile(userId: string, path: string, content: string): Promise<void> {
  await ensureComputer(userId);
  const abs = resolveWorkspacePath(path);
  const r = await docker(
    ['exec', '-i', containerName(userId), 'sh', '-c', 'mkdir -p "$(dirname "$1")" && cat > "$1"', 'sh', abs],
    { input: content },
  );
  if (r.code !== 0) throw new Error(r.stderr.trim() || `Could not write ${path}`);
}

export async function listFiles(userId: string, path: string): Promise<ComputerFile[]> {
  await ensureComputer(userId);
  const r = await docker(['exec', containerName(userId), 'python3', '/opt/opa/ls.py', resolveWorkspacePath(path)]);
  if (r.code !== 0) throw new Error(r.stderr.trim() || `Could not list ${path}`);
  return JSON.parse(r.stdout.toString('utf8')) as ComputerFile[];
}

export interface BrowseResult { url: string; title: string; text: string; screenshot: string }

/** Opens a URL in the computer's headless Chromium, returns the page text and saves a screenshot. */
export async function browse(userId: string, url: string): Promise<BrowseResult> {
  await ensureComputer(userId);
  const r = await docker(['exec', '-w', WORKSPACE, containerName(userId), 'python3', '/opt/opa/browse.py', url], { timeoutSec: 90 });
  if (r.code !== 0) throw new Error(r.stderr.trim().slice(-500) || `Browser failed on ${url}`);
  const res = JSON.parse(r.stdout.toString('utf8')) as BrowseResult;
  lastBrowse.set(userId, { url: res.url, screenshot: res.screenshot });
  addComputerLog(userId, `browse ${url}`, 0, `${res.title}\n${res.text.slice(0, 500)}`);
  publish(userId, { type: 'computer', status: { enabled: true, state: 'running', lastUrl: res.url, lastScreenshotPath: res.screenshot } });
  return res;
}

export async function computerStatus(userId: string): Promise<ComputerStatus> {
  if (!computerEnabled()) return { enabled: false, state: 'off' };
  const b = lastBrowse.get(userId);
  return { enabled: true, state: await state(userId), lastUrl: b?.url, lastScreenshotPath: b?.screenshot };
}

/** Stop computers nobody has used for a while; their /workspace volume stays. */
export function startIdleReaper() {
  if (!computerEnabled()) return;
  setInterval(async () => {
    const cutoff = Date.now() - config.computer.idleMinutes * 60_000;
    for (const [userId, seen] of lastSeen) {
      if (seen < cutoff) {
        lastSeen.delete(userId);
        await docker(['stop', '-t', '5', containerName(userId)]);
      }
    }
  }, 60_000).unref();
}
