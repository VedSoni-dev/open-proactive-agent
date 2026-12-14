/**
 * Proactive work: routines fire on a cron schedule and start a run with no one watching.
 * The agent reports anything worth the user's attention with the `notify` tool.
 */
import { Cron } from 'croner';
import { addMessage, allEnabledRoutines, createRun, createThread, now, updateRoutine } from './db.ts';
import { enqueue } from './agent/runner.ts';
import type { Routine } from '@open-proactive-agent/protocol';

type Scheduled = Routine & { userId: string };
const jobs = new Map<string, Cron>();

export function validateSchedule(schedule: string, timezone: string) {
  try {
    new Cron(schedule, { timezone, paused: true }).stop();
  } catch (err) {
    throw new Error(`Invalid schedule "${schedule}" in ${timezone}: ${(err as Error).message}`);
  }
}

export function nextRunAt(routineId: string): string | undefined {
  return jobs.get(routineId)?.nextRun()?.toISOString();
}

export function scheduleRoutine(r: Scheduled) {
  unscheduleRoutine(r.id);
  if (!r.enabled) return;
  const job = new Cron(r.schedule, { timezone: r.timezone, name: r.id, protect: true, unref: true }, () => { fireRoutine(r); });
  jobs.set(r.id, job);
}

export function unscheduleRoutine(id: string) {
  jobs.get(id)?.stop();
  jobs.delete(id);
}

export function fireRoutine(r: Scheduled) {
  const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: r.timezone });
  const thread = createThread(r.userId, `${r.name} · ${date}`);
  addMessage({
    threadId: thread.id,
    role: 'user',
    text:
      `[Scheduled routine "${r.name}"; the user is not watching.]\n\n${r.instruction}\n\n` +
      'When you find something worth the user\'s attention, call `notify` with a clear title and the details. ' +
      'If there is nothing new or important, finish without notifying.',
  });
  const run = createRun(r.userId, thread.id, 'routine', r.id);
  updateRoutine(r.userId, r.id, { lastRunAt: now() });
  enqueue(run.id);
  return run;
}

export function startRoutines() {
  for (const r of allEnabledRoutines()) {
    try {
      scheduleRoutine(r);
    } catch (err) {
      console.warn(`[routines] skipping ${r.id}: ${(err as Error).message}`);
    }
  }
  console.log(`[routines] ${jobs.size} scheduled`);
}
